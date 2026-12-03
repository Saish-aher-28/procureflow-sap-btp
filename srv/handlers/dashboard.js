'use strict';

const cds = require('@sap/cds');
const { cents, money } = require('./policy');

function installDashboard(service) {
  service.on('summary', async (req) => {
    const rows = await cds.tx(req).run(SELECT.from(service.entities.StatusDistribution));
    const counts = Object.fromEntries(rows.map(({ status, count }) => [status, Number(count)]));
    const totals = await cds.tx(req).run(SELECT.from(service.entities.Expenditure));
    return {
      total: Object.values(counts).reduce((sum, count) => sum + count, 0),
      pendingManager: counts.PENDING_MANAGER ?? 0,
      pendingFinance: counts.PENDING_FINANCE ?? 0,
      approved: counts.APPROVED ?? 0,
      rejected: counts.REJECTED ?? 0,
      approvedExpenditure: money(totals.reduce((sum, row) => sum + cents(row.total), 0n)),
    };
  });

  service.on('report', async (req) => {
    const { section, department, fromDate, toDate, status } = req.data;
    if (fromDate && toDate && fromDate > toDate)
      req.reject(400, 'End date must follow the start date.');
    if (!['metrics', 'status', 'spend', 'recent', 'pending', 'departments'].includes(section))
      req.reject(400, 'Unknown dashboard section.');
    const tx = cds.tx(req);
    const db = cds.entities('procureflow');
    const conditions = {};
    if (department && section !== 'departments') conditions.department = department;
    if (status && section !== 'departments') conditions.status = status;
    if (fromDate || toDate) {
      conditions.createdAt = {};
      if (fromDate) conditions.createdAt['>='] = fromDate + 'T00:00:00.000Z';
      if (toDate) conditions.createdAt['<='] = toDate + 'T23:59:59.999Z';
    }
    const table = (stage) => {
      const query = SELECT.from(db.PurchaseRequests);
      const filtered = Object.keys(conditions).length > 0;
      if (filtered) query.where(conditions);
      if (stage) {
        if (filtered) query.and({ status: stage });
        else query.where({ status: stage });
      }
      return query;
    };
    if (section === 'departments')
      return {
        rows: await tx.run(
          SELECT.distinct.from(db.PurchaseRequests).columns('department').orderBy('department'),
        ),
      };
    if (section === 'recent' || section === 'pending') {
      const query = table(
        section === 'pending' ? { in: ['PENDING_MANAGER', 'PENDING_FINANCE'] } : undefined,
      )
        .columns(
          'ID',
          'requestNumber',
          'department',
          'status',
          { ref: ['totalAmount'], as: 'amount' },
          { ref: ['createdAt'], as: 'date' },
        )
        .orderBy('modifiedAt desc', 'ID')
        .limit(50);
      return { rows: await tx.run(query) };
    }
    if (section === 'status') {
      const query = table()
        .columns('status', { func: 'count', args: [{ val: 1 }], as: 'count' })
        .groupBy('status')
        .orderBy('status');
      return { rows: await tx.run(query) };
    }
    const spend = table('APPROVED')
      .columns('department', {
        func: 'round',
        args: [{ func: 'sum', args: [{ ref: ['totalAmount'] }] }, { val: 2 }],
        as: 'amount',
      })
      .groupBy('department')
      .orderBy('department');
    const amounts = await tx.run(spend);
    if (section === 'spend') return { rows: amounts };
    const counts = await tx.run(
      table()
        .columns('status', {
          func: 'count',
          args: [{ val: 1 }],
          as: 'count',
        })
        .groupBy('status'),
    );
    const values = Object.fromEntries(
      counts.map(({ status: state, count }) => [state, Number(count)]),
    );
    return {
      metrics: {
        total: Object.values(values).reduce((sum, count) => sum + count, 0),
        pendingManager: values.PENDING_MANAGER ?? 0,
        pendingFinance: values.PENDING_FINANCE ?? 0,
        approved: values.APPROVED ?? 0,
        rejected: values.REJECTED ?? 0,
        approvedExpenditure: money(amounts.reduce((sum, row) => sum + cents(row.amount), 0n)),
      },
    };
  });
}

module.exports = { installDashboard };
