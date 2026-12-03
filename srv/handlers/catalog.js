'use strict';

const cds = require('@sap/cds');
const { randomUUID } = require('node:crypto');
const { codePattern } = require('../integrations/suppliers');
const { SupplierMissing } = require('../integrations/http');
const { cents } = require('./policy');

function installCatalog(service, supplier, provider, workflow) {
  const db = cds.entities('procureflow');
  const log = cds.log('suppliers');

  function requiredText(req, field, label, max) {
    if (req.event !== 'CREATE' && !(field in req.data)) return;
    const value = req.data[field];
    if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
      req.reject(400, label + ' is required and must be at most ' + max + ' characters.', field);
    req.data[field] = value.trim();
  }

  service.before(['CREATE', 'UPDATE'], 'Suppliers', (req) => {
    requiredText(req, 'supplierCode', 'Supplier code', 20);
    requiredText(req, 'supplierName', 'Supplier name', 120);
    if ('supplierCode' in req.data && !codePattern.test(req.data.supplierCode))
      req.reject(400, 'Use 2 to 20 uppercase letters, numbers or hyphens.', 'supplierCode');
    if (req.data.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.data.contactEmail))
      req.reject(400, 'Enter a valid contact email.', 'contactEmail');
    if (req.data.contactPhone && !/^[+0-9 ()-]{3,40}$/.test(req.data.contactPhone))
      req.reject(400, 'Enter a valid contact telephone number.', 'contactPhone');
  });

  service.before(['CREATE', 'UPDATE'], 'Products', async (req) => {
    requiredText(req, 'productCode', 'Product code', 20);
    requiredText(req, 'productName', 'Product name', 120);
    requiredText(req, 'category', 'Product category', 60);
    if ('currency' in req.data && req.data.currency !== 'INR')
      req.reject(400, 'Only INR is supported.', 'currency');
    if (req.event === 'CREATE' || 'unitPrice' in req.data) {
      try {
        const price = cents(req.data.unitPrice);
        if (price === 0n || price > 9999999999999n) throw new Error();
      } catch {
        req.reject(
          400,
          'Enter a positive INR unit price with at most two decimal places.',
          'unitPrice',
        );
      }
    }
    if (req.event === 'CREATE' || 'supplier_ID' in req.data) {
      const row =
        req.data.supplier_ID &&
        (await cds.tx(req).run(SELECT.one.from(db.Suppliers, req.data.supplier_ID)));
      if (!row) req.reject(400, 'Select an existing supplier.', 'supplier_ID');
    }
  });

  for (const [entity, foreignKey] of [
    ['Products', 'product_ID'],
    ['Suppliers', 'supplier_ID'],
  ]) {
    service.before('DELETE', entity, async (req) => {
      const tx = cds.tx(req);
      const ID = req.params[0]?.ID;
      const referenced = await tx.run(
        SELECT.one
          .from(db.PurchaseRequests)
          .columns('ID')
          .where({ [foreignKey]: ID }),
      );
      if (
        referenced ||
        (entity === 'Suppliers' &&
          (await tx.run(SELECT.one.from(db.Products).columns('ID').where({ supplier_ID: ID }))))
      )
        req.reject(409, 'This record is in use. Deactivate it instead.');
    });
  }

  async function synchronize(req, supplierCode, retryKey = randomUUID()) {
    if (!codePattern.test(supplierCode ?? '')) req.reject(400, 'Invalid supplier code.');
    const ID = randomUUID();
    const start = Date.now();
    const startedAt = new Date(start).toISOString();
    try {
      await cds.tx((tx) =>
        tx.run(
          INSERT.into(db.IntegrationExecutions).entries({
            ID,
            retryKey,
            supplierCode,
            provider,
            startedAt,
            outcome: 'RUNNING',
            integrationName: 'Supplier profile lookup',
          }),
        ),
      );
    } catch (error) {
      if (await cds.db.run(SELECT.one.from(db.IntegrationExecutions).where({ retryKey })))
        req.reject(409, 'A retry has already been registered for this execution.');
      throw error;
    }
    let retryCount = 0;
    function finish(tx, responseStatus, errorSummary) {
      return tx.run(
        UPDATE(db.IntegrationExecutions, ID).set({
          completedAt: new Date().toISOString(),
          durationMs: Date.now() - start,
          retryCount,
          outcome: errorSummary ? 'FAILED' : 'SUCCEEDED',
          responseStatus,
          errorSummary,
        }),
      );
    }
    try {
      const profile = await supplier(supplierCode, () => {
        retryCount += 1;
      });
      const row = await cds.tx(async (tx) => {
        const existing = await tx.run(SELECT.one.from(db.Suppliers).where({ supplierCode }));
        if (existing) {
          await tx.run(UPDATE(db.Suppliers, existing.ID).set(profile));
          await finish(tx, 200, null);
          return { ...profile, ID: existing.ID };
        }
        const record = { ...profile, ID: randomUUID() };
        await tx.run(INSERT.into(db.Suppliers).entries(record));
        await finish(tx, 200, null);
        return record;
      });
      return row;
    } catch (error) {
      const missing = error instanceof SupplierMissing;
      const status = missing ? 404 : 502;
      const message = missing
        ? 'Supplier not found in the source system.'
        : 'The supplier operation could not be completed.';
      await cds.tx((tx) => finish(tx, status, message));
      if (!missing) log.warn({ event: 'supplier_lookup_failed', correlationID: ID });
      req.reject(status, message);
    }
  }

  service.on('reconcileWorkflow', async (req) => {
    if (!workflow.read) req.reject(409, 'Local workflows are managed in CAP.');
    const { requestID } = req.data;
    const current = await cds.tx((tx) => tx.run(SELECT.one.from(db.PurchaseRequests, requestID)));
    if (!current?.workflowInstanceId)
      req.reject(409, 'A confirmed remote instance ID is required.');
    let remoteStatus;
    try {
      remoteStatus = await workflow.read(current.workflowInstanceId);
    } catch {
      req.reject(502, 'The SAP workflow status could not be confirmed.');
    }
    await cds.tx(async (tx) => {
      const row = await tx.run(SELECT.one.from(db.PurchaseRequests, requestID));
      const job = await tx.run(SELECT.one.from(db.WorkflowStarts, requestID));
      if (
        !job ||
        row?.workflowInstanceId !== current.workflowInstanceId ||
        ['SENDING', 'CANCEL_SENDING'].includes(job.state)
      )
        req.reject(409, 'Refresh after dispatch completes.');
      const terminal = ['APPROVED', 'REJECTED', 'CANCELLED'].includes(row.status);
      const remoteTerminal = ['COMPLETED', 'CANCELED'].includes(remoteStatus);
      const state = terminal
        ? remoteTerminal
          ? 'SYNCED'
          : 'CANCEL_QUEUED'
        : remoteTerminal || remoteStatus === 'ERRONEOUS'
          ? 'REVIEW'
          : 'STARTED';
      const changed = await tx.run(
        UPDATE(db.WorkflowStarts)
          .set({
            state,
            remoteStatus,
            updatedAt: new Date().toISOString(),
            nextAttemptAt: null,
            failure:
              state === 'REVIEW'
                ? 'SAP execution needs review. CAP approval state was preserved.'
                : null,
          })
          .where({ requestID, state: job.state, updatedAt: job.updatedAt }),
      );
      if (changed !== 1) req.reject(409, 'The workflow changed. Refresh and try again.');
    });
  });

  service.on('synchronizeSupplier', (req) => synchronize(req, req.data.supplierCode));
  service.on('retrySupplierSync', async (req) => {
    const execution = await cds.tx((tx) =>
      tx.run(SELECT.one.from(db.IntegrationExecutions, req.data.executionID)),
    );
    if (!execution || execution.outcome !== 'FAILED' || execution.responseStatus !== 502)
      req.reject(409, 'Only failed supplier executions with a transient error can be retried.');
    return synchronize(req, execution.supplierCode, execution.ID);
  });
}

module.exports = { installCatalog };
