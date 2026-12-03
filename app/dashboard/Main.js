sap.ui.define(
  [
    'sap/m/App',
    'sap/m/Page',
    'sap/m/VBox',
    'sap/m/FlexBox',
    'sap/m/GenericTile',
    'sap/m/TileContent',
    'sap/m/NumericContent',
    'sap/m/Title',
    'sap/m/Table',
    'sap/m/Column',
    'sap/m/ColumnListItem',
    'sap/m/Text',
    'sap/m/MessageStrip',
    'sap/m/DatePicker',
    'sap/m/Select',
    'sap/ui/core/Item',
    'sap/m/Button',
    'sap/m/Label',
    'sap/m/ProgressIndicator',
    'procureflow/shared/Api',
  ],
  function (
    App,
    Page,
    VBox,
    FlexBox,
    GenericTile,
    TileContent,
    NumericContent,
    Title,
    Table,
    Column,
    ColumnListItem,
    Text,
    MessageStrip,
    DatePicker,
    Select,
    Item,
    Button,
    Label,
    ProgressIndicator,
    api,
  ) {
    'use strict';

    const states = {
      DRAFT: 'Draft',
      PENDING_MANAGER: 'Pending manager',
      PENDING_FINANCE: 'Pending finance',
      APPROVED: 'Approved',
      REJECTED: 'Rejected',
      CANCELLED: 'Cancelled',
    };
    const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
    const dept = new Select({ items: [new Item({ key: '', text: 'All departments' })] });
    const state = new Select({
      items: [
        new Item({ key: '', text: 'All statuses' }),
        ...Object.entries(states).map(([key, text]) => new Item({ key, text })),
      ],
    });
    const from = new DatePicker({ valueFormat: 'yyyy-MM-dd' });
    const to = new DatePicker({ valueFormat: 'yyyy-MM-dd' });
    const root = new VBox().addStyleClass('workspace-page');
    const group = (text, control) =>
      new VBox({ items: [new Label({ text, labelFor: control }), control] }).addStyleClass(
        'sapUiSmallMarginEnd sapUiTinyMarginBottom',
      );

    root.addItem(
      new FlexBox({
        wrap: 'Wrap',
        alignItems: 'End',
        items: [
          group('Department', dept),
          group('Request status', state),
          group('Created from', from),
          group('Created through', to),
          new Button({ text: 'Refresh dashboard', press: refresh }).addStyleClass(
            'sapUiTinyMarginBottom',
          ),
        ],
      }).addStyleClass('workspace-surface workspace-filters'),
    );
    const sections = {
      metrics: 'Purchase request KPIs',
      status: 'Status distribution',
      spend: 'Approved expenditure by department',
      recent: 'Recent purchase requests',
      pending: 'Pending approval queue',
    };
    const boxes = Object.fromEntries(
      Object.entries(sections).map(([key, text]) => {
        const heading = new Title({ text, level: 'H2' });
        const box = new VBox();
        root.addItem(new VBox({ items: [heading, box] }).addStyleClass('workspace-surface'));
        return [key, box];
      }),
    );
    const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
    function report(section) {
      const quoted = (value) =>
        value ? "'" + encodeURIComponent(value.replaceAll("'", "''")) + "'" : 'null';
      const day = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : 'null');
      return api.request(
        "dashboard/report(section='" +
          section +
          "',department=" +
          quoted(dept.getSelectedKey()) +
          ',fromDate=' +
          day(from.getValue()) +
          ',toDate=' +
          day(to.getValue()) +
          ',status=' +
          quoted(state.getSelectedKey()) +
          ')',
      );
    }

    function render(key, result) {
      if (key === 'metrics') {
        const measures = [
          ['Total requests', 'total', ''],
          ['Pending manager', 'pendingManager', 'PENDING_MANAGER'],
          ['Pending finance', 'pendingFinance', 'PENDING_FINANCE'],
          ['Approved', 'approved', 'APPROVED'],
          ['Rejected', 'rejected', 'REJECTED'],
          ['Approved expenditure', 'approvedExpenditure', 'APPROVED'],
        ];
        return new FlexBox({
          wrap: 'Wrap',
          items: measures.map(([header, value, filter]) =>
            new GenericTile({
              header,
              press: () => {
                state.setSelectedKey(filter);
                refresh();
                boxes.recent.getDomRef()?.scrollIntoView();
              },
              tileContent: [
                new TileContent({
                  content:
                    value === 'approvedExpenditure'
                      ? new Text({ text: money.format(result.metrics[value]) }).addStyleClass(
                          'procurement-kpi-spend',
                        )
                      : new NumericContent({ value: String(result.metrics[value]) }),
                }),
              ],
            }).addStyleClass('sapUiTinyMarginEnd sapUiTinyMarginBottom'),
          ),
        });
      }
      if (key === 'status' || key === 'spend') {
        const rows = result.rows ?? [];
        const max = Math.max(1, ...rows.map((row) => Number(row.count ?? row.amount)));
        return new VBox({
          items: rows.length
            ? rows.map((row) => {
                const label = row.status ? states[row.status] : row.department;
                const value = row.count ?? row.amount;
                return new ProgressIndicator({
                  percentValue: (Number(value) / max) * 100,
                  displayValue: label + ' · ' + (key === 'spend' ? money.format(value) : value),
                  state: row.status === 'REJECTED' ? 'Error' : 'Information',
                }).addStyleClass('sapUiTinyMarginBottom');
              })
            : [new Text({ text: 'No results for these filters.' })],
        });
      }
      return new Table({
        noDataText: 'No matching requests.',
        columns: ['Request', 'Department', 'Amount', 'Status', 'Created'].map(
          (text, i) =>
            new Column({
              header: new Text({ text }),
              demandPopin: i > 0,
              minScreenWidth: i ? 'Tablet' : '',
            }),
        ),
        items: (result.rows ?? []).map(
          (row) =>
            new ColumnListItem({
              cells: [
                row.requestNumber,
                row.department,
                money.format(row.amount),
                states[row.status],
                dates.format(new Date(row.date)),
              ].map((text) => new Text({ text })),
            }),
        ),
      });
    }

    const generations = new Map();
    async function load(key) {
      const generation = (generations.get(key) ?? 0) + 1;
      generations.set(key, generation);
      const box = boxes[key];
      box.setBusy(true);
      try {
        const result = render(key, await report(key));
        if (generations.get(key) !== generation) return result.destroy();
        box.destroyItems();
        box.addItem(result);
      } catch (error) {
        if (generations.get(key) !== generation) return;
        box.destroyItems();
        box.addItem(new MessageStrip({ text: error.message, type: 'Error', showIcon: true }));
        box.addItem(new Button({ text: 'Retry ' + sections[key], press: () => load(key) }));
      } finally {
        if (generations.get(key) === generation) box.setBusy(false);
      }
    }
    function refresh() {
      return Promise.all(Object.keys(sections).map(load));
    }
    dept.attachChange(refresh);
    state.attachChange(refresh);
    from.attachChange(refresh);
    to.attachChange(refresh);
    report('departments')
      .then(({ rows }) =>
        (rows ?? []).forEach(({ department }) =>
          dept.addItem(new Item({ key: department, text: department })),
        ),
      )
      .catch(() => {});
    document.getElementById('content').textContent = '';
    new App({ pages: [new Page({ title: 'Management dashboard', content: [root] })] }).placeAt(
      'content',
    );
    refresh();
  },
);
