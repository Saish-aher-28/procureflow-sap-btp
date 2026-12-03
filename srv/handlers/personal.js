'use strict';

const cds = require('@sap/cds');
const { randomUUID } = require('node:crypto');

function installPersonal(service, localDemo) {
  const db = cds.entities('procureflow');
  const person = (req) =>
    SELECT.one
      .from(db.Employees)
      .columns('ID', 'fullName', 'role', 'department')
      .where({ login: req.user.id, active: true });
  service.on('profile', async (req) => {
    const row = await cds.tx(req).run(person(req));
    if (!row || !req.user.is(row.role)) req.reject(403, 'No active workspace is assigned.');
    return { name: row.fullName, role: row.role, department: row.department, localDemo };
  });
  for (const event of ['markRead', 'markAllRead']) {
    service.on(event, async (req) => {
      const tx = cds.tx(req);
      const row = await tx.run(person(req));
      if (!row || !req.user.is(row.role)) req.reject(403);
      const where = { recipient_ID: row.ID, readAt: null };
      if (event === 'markRead') where.ID = req.data.notificationID;
      await tx.run(UPDATE(db.Notifications).set({ readAt: new Date().toISOString() }).where(where));
    });
  }
}

async function notify(tx, db, row, patch, decision, role, transitionID, now) {
  const state = patch.status;
  const deliveries = [];
  function add(recipient, kind, text) {
    if (recipient)
      deliveries.push({
        ID: randomUUID(),
        recipient_ID: recipient,
        request_ID: row.ID,
        transitionID,
        kind,
        text: row.requestNumber + ' · ' + text,
        createdAt: now,
      });
  }
  if (decision === 'SUBMIT' || decision === 'AUTO_APPROVE')
    add(
      row.employee_ID,
      'SUBMITTED',
      decision === 'AUTO_APPROVE'
        ? 'Submitted and automatically approved'
        : 'Submitted for approval',
    );
  if (decision === 'SUBMIT')
    add(patch.assignedManager_ID, 'MANAGER_TASK', 'Manager review assigned');
  if (decision === 'APPROVE')
    add(row.employee_ID, role.toUpperCase() + '_APPROVED', role + ' approved');
  if (state === 'PENDING_FINANCE') {
    const reviewers = await tx.run(
      SELECT.from(db.Employees).columns('ID').where({ role: 'Finance', active: true }),
    );
    for (const reviewer of reviewers) add(reviewer.ID, 'FINANCE_TASK', 'Finance review assigned');
  }
  if (decision === 'REJECT') add(row.employee_ID, 'REJECTED', role + ' rejected');
  if (decision === 'CANCEL') {
    add(row.employee_ID, 'CANCELLED', 'Cancelled');
    add(row.assignedManager_ID, 'CANCELLED', 'Cancelled');
    if (row.currentApprovalLevel >= 2) {
      const reviewers = await tx.run(
        SELECT.from(db.Employees).columns('ID').where({ role: 'Finance', active: true }),
      );
      for (const reviewer of reviewers) add(reviewer.ID, 'CANCELLED', 'Cancelled');
    }
  }
  if (deliveries.length) await tx.run(INSERT.into(db.Notifications).entries(deliveries));
}

module.exports = { installPersonal, notify };
