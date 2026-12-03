'use strict';

const cds = require('@sap/cds');
const { notify } = require('./personal');
const { employee } = require('../security/identity');
const { cents, money, policy } = require('./policy');
const { randomUUID } = require('node:crypto');

const pending = new Set(['DRAFT', 'PENDING_MANAGER', 'PENDING_FINANCE']);
const terminal = new Set(['APPROVED', 'REJECTED', 'CANCELLED']);

function installRequests(service, role, workflow) {
  const db = cds.entities('procureflow');
  const classify = policy(process.env.AUTO_LIMIT, process.env.FINANCE_LIMIT);

  async function owned(req, tx, id, actor) {
    const row = await tx.run(SELECT.one.from(db.PurchaseRequests, id));
    if (!row) req.reject(404, 'Request not found.');
    if (role === 'Employee' && row.employee_ID !== actor.ID) req.reject(404, 'Request not found.');
    if (role === 'Manager' && (row.assignedManager_ID !== actor.ID || !row.submittedAt)) {
      req.reject(404, 'Request not found.');
    }
    if (role === 'Finance' && (!row.financeRequired || row.currentApprovalLevel < 2)) {
      req.reject(404, 'Request not found.');
    }
    return row;
  }

  async function draftFields(req, tx) {
    const { quantity, productID, supplierID, priority = 'NORMAL' } = req.data;
    const justification = req.data.businessJustification?.trim();
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
      req.reject(400, 'Quantity must be an integer from 1 to 1000.');
    }
    if (!justification || justification.length > 1000)
      req.reject(400, 'Business justification is required.');
    if (!['LOW', 'NORMAL', 'HIGH'].includes(priority)) req.reject(400, 'Invalid priority.');
    if (!productID) req.reject(400, 'Select a product.');
    const product = await tx.run(SELECT.one.from(db.Products, productID));
    if (!product)
      req.reject(400, 'The product does not exist. Select another product.', 'productID');
    if (!product.active || product.currency !== 'INR')
      req.reject(400, 'Select an active INR product.', 'productID');
    const supplier = await tx.run(SELECT.one.from(db.Suppliers, product.supplier_ID));
    if (!supplier)
      req.reject(
        400,
        'The product has no available supplier. Select another product.',
        'supplierID',
      );
    if (!supplier.active || (supplierID && supplierID !== supplier.ID))
      req.reject(400, 'Select a product with a matching active supplier.', 'supplierID');
    const price = cents(product.unitPrice);
    const total = price * BigInt(quantity);
    if (total > 999999999999999n) req.reject(400, 'The amount exceeds the purchase request limit.');
    return {
      quantity,
      product_ID: product.ID,
      supplier_ID: supplier.ID,
      priority,
      businessJustification: justification,
      currency: product.currency,
      unitPrice: money(price),
      totalAmount: money(total),
    };
  }

  async function update(req, tx, row, patch) {
    const changed = await tx.run(
      UPDATE(db.PurchaseRequests)
        .set({
          ...patch,
          version: row.version + 1,
        })
        .where({ ID: row.ID, version: row.version, status: row.status }),
    );
    if (changed !== 1) req.reject(409, 'The request changed. Refresh and try again.');
  }

  if (role === 'Employee') {
    service.on('approvalPolicy', () => ({
      automaticThreshold: process.env.AUTO_LIMIT ?? '10000',
      financeThreshold: process.env.FINANCE_LIMIT ?? '50000',
    }));
    service.on('createDraft', async (req) => {
      const tx = cds.tx(req);
      const actor = await employee(req, tx, db, role);
      const ID = randomUUID();
      const fields = await draftFields(req, tx);
      await tx.run(
        INSERT.into(db.PurchaseRequests).entries({
          ID,
          requestNumber:
            'PR-' +
            new Date().getUTCFullYear() +
            '-' +
            ID.slice(0, 18).replaceAll('-', '').toUpperCase(),
          employee_ID: actor.ID,
          department: actor.department,
          ...fields,
        }),
      );
      return ID;
    });
    service.on('editDraft', async (req) => {
      const tx = cds.tx(req);
      const actor = await employee(req, tx, db, role);
      const row = await owned(req, tx, req.data.requestID, actor);
      if (row.status !== 'DRAFT' || row.version !== req.data.version) {
        req.reject(409, 'Only the current version of a draft can be edited.');
      }
      const fields = await draftFields(req, tx);
      if (fields.product_ID === row.product_ID && fields.supplier_ID === row.supplier_ID) {
        const total = cents(row.unitPrice) * BigInt(fields.quantity);
        if (total > 999999999999999n)
          req.reject(400, 'The amount exceeds the purchase request limit.');
        fields.unitPrice = row.unitPrice;
        fields.totalAmount = money(total);
      }
      await update(req, tx, row, fields);
      return row.ID;
    });
  }

  async function transition(req) {
    const tx = cds.tx(req);
    const actor = await employee(req, tx, db, role);
    const row = await owned(req, tx, req.params[0].ID, actor);
    const now = new Date().toISOString();
    const comments = req.data.comments?.trim() || null;
    const patch = {};
    let decision;
    let manager;
    if (req.event === 'submitRequest') {
      if (row.status !== 'DRAFT') req.reject(409, 'Only drafts can be submitted.');
      if (req.data.version != null && req.data.version !== row.version)
        req.reject(409, 'The draft changed. Reload it before submitting.');
      const current = await draftFields(
        {
          data: {
            productID: row.product_ID,
            supplierID: row.supplier_ID,
            quantity: row.quantity,
            businessJustification: row.businessJustification,
            priority: row.priority,
          },
          reject: req.reject.bind(req),
        },
        tx,
      );
      if (cents(current.unitPrice) !== cents(row.unitPrice)) {
        let matchesPrice = false;
        if (req.data.confirmedUnitPrice != null) {
          try {
            matchesPrice = cents(req.data.confirmedUnitPrice) === cents(current.unitPrice);
          } catch {
            req.reject(400, 'Enter a valid confirmed unit price.', 'confirmedUnitPrice');
          }
        }
        if (!matchesPrice || req.data.version !== row.version) {
          req.reject(
            409,
            'The catalog unit price changed to INR ' +
              current.unitPrice +
              '. Review the current amount and explicitly confirm the price before submitting.',
          );
        }
        Object.assign(patch, { unitPrice: current.unitPrice, totalAmount: current.totalAmount });
      }
      const { automatic, financeRequired } = classify(current.totalAmount);
      if (!automatic) {
        if (!actor.manager_ID) req.reject(422, 'No eligible manager is assigned.');
        manager = await tx.run(SELECT.one.from(db.Employees, actor.manager_ID));
        if (!manager?.active || manager.role !== 'Manager' || manager.ID === actor.ID) {
          req.reject(422, 'No eligible manager is assigned.');
        }
      }
      Object.assign(patch, {
        assignedManager_ID: manager?.ID ?? null,
        submittedAt: now,
        financeRequired,
        status: automatic ? 'APPROVED' : 'PENDING_MANAGER',
        currentApprovalLevel: automatic ? 0 : 1,
      });
      decision = automatic ? 'AUTO_APPROVE' : 'SUBMIT';
    } else if (req.event === 'cancelRequest') {
      if (!pending.has(row.status)) req.reject(409, 'Only open requests can be cancelled.');
      patch.status = 'CANCELLED';
      decision = 'CANCEL';
    } else {
      if (row.employee_ID === actor.ID) req.reject(403, 'Self-approval is prohibited.');
      const required = role === 'Manager' ? 'PENDING_MANAGER' : 'PENDING_FINANCE';
      if (row.status !== required)
        req.reject(409, 'This request is no longer pending your decision.');
      if (req.event === 'rejectRequest') {
        if (!comments) req.reject(400, 'Enter a rejection reason.');
        patch.status = 'REJECTED';
        patch.rejectionReason = comments;
        decision = 'REJECT';
      } else {
        patch.status = role === 'Manager' && row.financeRequired ? 'PENDING_FINANCE' : 'APPROVED';
        if (patch.status === 'PENDING_FINANCE') patch.currentApprovalLevel = 2;
        decision = 'APPROVE';
      }
    }
    if (terminal.has(patch.status)) patch.completedAt = now;
    // Guard the write before recording history or scheduling an external side effect.
    await update(req, tx, row, patch);
    if (req.event === 'submitRequest' && (!workflow.start || patch.status !== 'APPROVED')) {
      const instanceId = await workflow.enqueue(tx, db.WorkflowStarts, {
        requestID: row.ID,
        requestNumber: row.requestNumber,
        requesterLogin: actor.login,
        managerLogin: manager?.login ?? null,
        totalAmount: String(patch.totalAmount ?? row.totalAmount),
        currency: row.currency,
        financeRequired: patch.financeRequired,
        initialStatus: patch.status,
      });
      if (instanceId) {
        await tx.run(UPDATE(db.PurchaseRequests, row.ID).set({ workflowInstanceId: instanceId }));
      }
    }
    if (workflow.start && terminal.has(patch.status)) {
      await tx.run(
        UPDATE(db.WorkflowStarts)
          .set({ state: 'SKIPPED', updatedAt: now })
          .where({ requestID: row.ID, state: 'QUEUED' }),
      );
      if (row.workflowInstanceId) {
        await tx.run(
          UPDATE(db.WorkflowStarts)
            .set({ state: 'CANCEL_QUEUED', updatedAt: now })
            .where({ requestID: row.ID, state: 'STARTED' }),
        );
      }
    }
    const transitionID = randomUUID();
    await tx.run(
      INSERT.into(db.ApprovalHistory).entries({
        ID: transitionID,
        purchaseRequest_ID: row.ID,
        approver_ID: decision === 'AUTO_APPROVE' ? null : actor.ID,
        approvalRole: decision === 'AUTO_APPROVE' ? 'System' : role,
        actorDisplayName: decision === 'AUTO_APPROVE' ? 'System' : actor.fullName,
        decision,
        previousStatus: row.status,
        newStatus: patch.status,
        comments,
        timestamp: now,
      }),
    );
    await notify(tx, db, row, patch, decision, role, transitionID, now);
    return tx.run(SELECT.one.from(service.entities.Requests, row.ID));
  }

  const actions =
    role === 'Employee' ? ['submitRequest', 'cancelRequest'] : ['approveRequest', 'rejectRequest'];
  for (const action of actions) service.on(action, 'Requests', transition);
}

module.exports = { installRequests };
