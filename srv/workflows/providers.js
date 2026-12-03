'use strict';

const { oauthClient, secureURL } = require('../integrations/http');

function localWorkflow() {
  return {
    async enqueue(tx, entity, context) {
      await tx.run(
        INSERT.into(entity).entries({
          requestID: context.requestID,
          state: 'LOCAL',
          context: '{}',
          updatedAt: new Date().toISOString(),
        }),
      );
      return 'local-' + context.requestID;
    },
  };
}

class WorkflowNotSent extends Error {}

function cloudWorkflow(env) {
  const startURL = secureURL(env.BPA_START_URL, 'BPA_START_URL');
  if (!env.BPA_DEFINITION_ID) throw new Error('Missing BPA_DEFINITION_ID');
  const accessToken = oauthClient(env, 'BPA');

  function instanceURL(instanceID) {
    const url = new URL(startURL);
    url.pathname = url.pathname.replace(/\/$/, '') + '/' + encodeURIComponent(instanceID);
    return url;
  }

  async function instanceHeaders() {
    return {
      Authorization: 'Bearer ' + (await accessToken()),
      ...(env.BPA_API_KEY ? { 'api-key': env.BPA_API_KEY } : {}),
    };
  }

  return {
    async enqueue(tx, entity, context) {
      await tx.run(
        INSERT.into(entity).entries({
          requestID: context.requestID,
          state: 'QUEUED',
          context: JSON.stringify(context),
          updatedAt: new Date().toISOString(),
        }),
      );
      return null;
    },
    async read(instanceID) {
      const response = await fetch(instanceURL(instanceID), {
        headers: await instanceHeaders(),
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error('Workflow status lookup failed');
      const payload = await response.json();
      if (
        payload.id !== instanceID ||
        !['RUNNING', 'SUSPENDED', 'ERRONEOUS', 'COMPLETED', 'CANCELED'].includes(payload.status)
      )
        throw new Error('Unexpected workflow status response');
      return payload.status;
    },
    async cancel(instanceID) {
      const response = await fetch(instanceURL(instanceID), {
        method: 'PATCH',
        headers: { ...(await instanceHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'CANCELED' }),
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error('Workflow cancellation failed');
    },
    async start(context) {
      let token;
      try {
        token = await accessToken();
      } catch {
        throw new WorkflowNotSent('Authentication failed before the workflow start was sent.');
      }
      const response = await fetch(startURL, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
          ...(env.BPA_API_KEY ? { 'api-key': env.BPA_API_KEY } : {}),
        },
        body: JSON.stringify({ definitionId: env.BPA_DEFINITION_ID, context }),
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error('Workflow start HTTP ' + response.status);
      const { id } = await response.json();
      if (typeof id !== 'string' || !id || id.length > 120)
        throw new Error('Invalid workflow response');
      return id;
    },
  };
}

function startDispatcher(cds, provider) {
  if (!provider.start) return;
  const tick = createDispatcher(cds, provider);
  const timer = setInterval(tick, 3000);
  timer.unref();
}

function createDispatcher(cds, provider) {
  const { WorkflowStarts, PurchaseRequests } = cds.entities('procureflow');
  const log = cds.log('workflow');
  let busy = false;
  return async () => {
    if (busy) return;
    busy = true;
    try {
      const job = await cds.tx(async (tx) => {
        const now = new Date().toISOString();
        const expired = new Date(Date.now() - 60000).toISOString();
        await tx.run(
          UPDATE(WorkflowStarts)
            .set({
              state: 'REVIEW',
              failure: 'Dispatch interrupted. Check the SAP instance before retrying.',
              updatedAt: now,
            })
            .where({ state: { in: ['SENDING', 'CANCEL_SENDING'] }, updatedAt: { '<': expired } }),
        );
        const row = await tx.run(
          SELECT.one.from(WorkflowStarts).where({ state: { in: ['QUEUED', 'CANCEL_QUEUED'] } })
            .and`(nextAttemptAt is null or nextAttemptAt <= ${now})`.orderBy(
            'updatedAt',
            'requestID',
          ),
        );
        if (!row) return null;
        const request = await tx.run(SELECT.one.from(PurchaseRequests, row.requestID));
        const cancel = row.state === 'CANCEL_QUEUED';
        if (
          !request ||
          (!cancel && !['PENDING_MANAGER', 'PENDING_FINANCE'].includes(request.status))
        ) {
          await tx.run(
            UPDATE(WorkflowStarts)
              .set({ state: 'SKIPPED', updatedAt: now })
              .where({ requestID: row.requestID, state: row.state }),
          );
          return null;
        }
        const claimed = await tx.run(
          UPDATE(WorkflowStarts)
            .set({ state: cancel ? 'CANCEL_SENDING' : 'SENDING', updatedAt: now })
            .where({ requestID: row.requestID, state: row.state }),
        );
        return claimed === 1 ? { ...row, cancel, request } : null;
      });
      if (!job) return;
      try {
        if (job.cancel) {
          await provider.cancel(job.request.workflowInstanceId);
          await cds.tx((tx) =>
            tx.run(
              UPDATE(WorkflowStarts, job.requestID).set({
                state: 'CANCELLED',
                updatedAt: new Date().toISOString(),
              }),
            ),
          );
          return;
        }
        const request = await cds.db.run(SELECT.one.from(PurchaseRequests, job.requestID));
        if (!['PENDING_MANAGER', 'PENDING_FINANCE'].includes(request?.status)) {
          await cds.db.run(
            UPDATE(WorkflowStarts, job.requestID).set({
              state: 'SKIPPED',
              updatedAt: new Date().toISOString(),
            }),
          );
          return;
        }
        const id = await provider.start(JSON.parse(job.context));
        await cds.tx(async (tx) => {
          await tx.run(UPDATE(PurchaseRequests, job.requestID).set({ workflowInstanceId: id }));
          const current = await tx.run(SELECT.one.from(PurchaseRequests, job.requestID));
          const cancelNeeded = ['CANCELLED', 'REJECTED', 'APPROVED'].includes(current.status);
          await tx.run(
            UPDATE(WorkflowStarts, job.requestID).set({
              state: cancelNeeded ? 'CANCEL_QUEUED' : 'STARTED',
              nextAttemptAt: null,
              failure: null,
              updatedAt: new Date().toISOString(),
            }),
          );
        });
      } catch (error) {
        if (error instanceof WorkflowNotSent && (job.retryCount ?? 0) < 3) {
          const retryCount = (job.retryCount ?? 0) + 1;
          await cds.db.run(
            UPDATE(WorkflowStarts, job.requestID).set({
              state: 'QUEUED',
              retryCount,
              failure: error.message,
              nextAttemptAt: new Date(Date.now() + 3000 * 2 ** retryCount).toISOString(),
              updatedAt: new Date().toISOString(),
            }),
          );
          return;
        }
        log.error({ event: 'workflow_start_requires_reconciliation', requestID: job.requestID });
        await cds.tx((tx) =>
          tx.run(
            UPDATE(WorkflowStarts, job.requestID).set({
              state: 'REVIEW',
              failure: 'SAP operation could not be confirmed. Reconcile before retrying.',
              updatedAt: new Date().toISOString(),
            }),
          ),
        );
      }
    } catch {
      log.error({ event: 'workflow_dispatch_failed' });
    } finally {
      busy = false;
    }
  };
}
module.exports = { localWorkflow, cloudWorkflow, startDispatcher, createDispatcher };
