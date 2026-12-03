sap.ui.define(
  [
    'sap/m/App',
    'sap/m/Page',
    'sap/m/VBox',
    'sap/m/HBox',
    'sap/m/FlexBox',
    'sap/m/Table',
    'sap/m/Column',
    'sap/m/ColumnListItem',
    'sap/m/Text',
    'sap/m/Button',
    'sap/m/SearchField',
    'sap/m/Select',
    'sap/ui/core/Item',
    'sap/m/Label',
    'sap/m/ObjectStatus',
    'sap/m/MessageStrip',
    'sap/m/MessageBox',
    'sap/m/Title',
    'procureflow/shared/Api',
  ],
  function (
    App,
    Page,
    VBox,
    HBox,
    FlexBox,
    Table,
    Column,
    ColumnListItem,
    Text,
    Button,
    SearchField,
    Select,
    Item,
    Label,
    ObjectStatus,
    MessageStrip,
    MessageBox,
    Title,
    api,
  ) {
    'use strict';

    const settings = {
      integration: {
        title: 'Integration Monitor',
        path: 'catalog/IntegrationExecutions?$orderby=startedAt desc,ID',
        labels: ['Supplier code', 'Provider', 'Outcome', 'Started', 'Duration', 'Action'],
      },
      workflow: {
        title: 'Workflow Monitor',
        path: 'catalog/WorkflowJobs?$orderby=updatedAt desc,ID',
        labels: [
          'Request',
          'Provider',
          'Approval state',
          'Synchronization',
          'Last update',
          'Details',
        ],
      },
      notifications: {
        title: 'Notifications',
        path: 'personal/Notifications',
        labels: ['Notification', 'Received', 'Status', 'Action'],
      },
    };
    const time = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    const date = (value) => (value ? time.format(new Date(value)) : '—');
    const text = (value) => new Text({ text: String(value ?? '—') });
    const approval = (value) =>
      ({
        DRAFT: 'Draft',
        APPROVED: 'Approved',
        REJECTED: 'Rejected',
        CANCELLED: 'Cancelled',
        PENDING_MANAGER: 'Pending manager',
        PENDING_FINANCE: 'Pending finance',
      })[value] ?? value;
    const chip = (value) =>
      new ObjectStatus({
        text: value ?? 'Unknown',
        state: ['FAILED', 'REVIEW', 'REJECTED'].includes(value)
          ? 'Error'
          : ['SUCCEEDED', 'APPROVED', 'STARTED', 'LOCAL'].includes(value)
            ? 'Success'
            : 'None',
      });

    function open(kind) {
      const config = settings[kind];
      const search = new SearchField({ placeholder: 'Search records', width: '16rem' });
      const status = new Select({ items: [new Item({ key: '', text: 'All statuses' })] });
      const provider = new Select({ items: [new Item({ key: '', text: 'All providers' })] });
      const metrics = new Title({ level: 'H2', visible: kind !== 'workflow' });
      const warning = new MessageStrip({ type: 'Error', showIcon: true, visible: false });
      const table = new Table({
        noDataText: 'No records match your selection.',
        columns: config.labels.map(
          (label, i) =>
            new Column({
              header: text(label),
              demandPopin: i > 0,
              minScreenWidth: i ? 'Tablet' : '',
            }),
        ),
      });
      let records = [];
      let role;
      const stateOf = (row) => row.outcome ?? row.state ?? (row.readAt ? 'Read' : 'Unread');
      const field = (label, control) =>
        new VBox({ items: [new Label({ text: label, labelFor: control }), control] }).addStyleClass(
          'sapUiSmallMarginEnd sapUiTinyMarginBottom',
        );
      const toolbar = new FlexBox({
        wrap: 'Wrap',
        alignItems: 'End',
        items: [
          field('Search', search),
          field('Status', status),
          ...(kind === 'notifications' ? [] : [field('Provider', provider)]),
          new Button({ text: 'Refresh', press: load }),
        ],
      });
      if (kind === 'notifications')
        toolbar.addItem(
          new Button({
            text: 'Mark all as read',
            press: () => operation('personal/markAllRead', {}),
          }),
        );

      async function operation(path, data) {
        warning.setVisible(false);
        table.setBusy(true);
        try {
          await api.request(path, 'POST', data);
          await load();
        } catch (error) {
          warning.setText(error.message).setVisible(true);
        } finally {
          table.setBusy(false);
        }
      }

      function info(row) {
        const lines =
          kind === 'integration'
            ? [
                ['Integration', row.integrationName],
                ['Correlation ID', row.ID],
                ['Supplier', row.supplierCode],
                ['Started', date(row.startedAt)],
                ['Completed', date(row.completedAt)],
                ['Response status', row.responseStatus],
                ['Retries', row.retryCount],
                ['Details', row.errorSummary],
              ]
            : [
                ['Request', row.requestNumber],
                ['Correlation ID', row.workflowInstanceId],
                ['Approval stage', approval(row.status)],
                ['Synchronization', row.state],
                ['SAP execution status', row.remoteStatus],
                ['Retries', row.retryCount],
                ['Last update', date(row.updatedAt)],
                ['Details', row.failure],
              ];
        MessageBox.information(
          lines.map(([label, value]) => label + ': ' + (value ?? '—')).join('\n'),
          { title: 'Execution details' },
        );
      }

      function cells(row) {
        if (kind === 'integration') {
          const buttons = [new Button({ text: 'Details', press: () => info(row) })];
          if (row.outcome === 'FAILED' && row.responseStatus === 502)
            buttons.push(
              new Button({
                text: 'Retry',
                press: () =>
                  MessageBox.confirm('Retry this supplier lookup?', {
                    onClose: (action) => {
                      if (action === MessageBox.Action.OK)
                        operation('catalog/retrySupplierSync', { executionID: row.ID });
                    },
                  }),
              }),
            );
          return [
            text(row.supplierCode),
            text(row.provider),
            chip(row.outcome),
            text(date(row.startedAt)),
            text(row.durationMs == null ? '—' : row.durationMs + ' ms'),
            new HBox({ items: buttons }),
          ];
        }
        if (kind === 'workflow') {
          const actions = [new Button({ text: 'Details', press: () => info(row) })];
          if (row.provider === 'SAP BPA' && row.workflowInstanceId)
            actions.push(
              new Button({
                text: 'Check SAP status',
                press: () => operation('catalog/reconcileWorkflow', { requestID: row.ID }),
              }),
            );
          return [
            text(row.requestNumber),
            text(row.provider),
            text(approval(row.status)),
            chip(row.state),
            text(date(row.updatedAt)),
            new HBox({ items: actions }),
          ];
        }
        const buttons = [
          new Button({
            text: 'Open request',
            enabled: ['Employee', 'Manager', 'Finance'].includes(role),
            press: () =>
              location.assign(
                '../' + role.toLowerCase() + '/index.html#/Requests(' + row.requestID + ')',
              ),
          }),
        ];
        if (!row.readAt)
          buttons.push(
            new Button({
              text: 'Mark as read',
              press: () => operation('personal/markRead', { notificationID: row.ID }),
            }),
          );
        return [
          text(row.text),
          text(date(row.createdAt)),
          chip(stateOf(row)),
          new HBox({ items: buttons }),
        ];
      }

      function render() {
        const term = search.getValue().trim().toLowerCase();
        const selected = records.filter(
          (row) =>
            (!status.getSelectedKey() || stateOf(row) === status.getSelectedKey()) &&
            (!provider.getSelectedKey() || row.provider === provider.getSelectedKey()) &&
            (!term ||
              [row.text, row.supplierCode, row.requestNumber, row.provider, row.ID].some((value) =>
                value?.toLowerCase().includes(term),
              )),
        );
        table.destroyItems();
        for (const row of selected) table.addItem(new ColumnListItem({ cells: cells(row) }));
        if (kind === 'integration') {
          const completed = selected.filter((row) => row.durationMs != null);
          const duration = completed.length
            ? Math.round(completed.reduce((sum, row) => sum + row.durationMs, 0) / completed.length)
            : 0;
          metrics.setText(
            [
              'Total ' + selected.length,
              'Successful ' + selected.filter((row) => row.outcome === 'SUCCEEDED').length,
              'Failed ' + selected.filter((row) => row.outcome === 'FAILED').length,
              'Average duration ' + duration + ' ms',
            ].join(' · '),
          );
        } else if (kind === 'notifications') {
          metrics.setText(records.filter((row) => !row.readAt).length + ' unread');
        }
      }

      function updateOptions(select, values, label) {
        const prior = select.getSelectedKey();
        select.destroyItems();
        select.addItem(new Item({ key: '', text: label }));
        for (const value of [...new Set(values.filter(Boolean))].sort()) {
          select.addItem(new Item({ key: value, text: value }));
        }
        select.setSelectedKey(values.includes(prior) ? prior : '');
      }

      async function load() {
        warning.setVisible(false);
        table.setBusy(true);
        try {
          records = await api.all(config.path);
          if (kind === 'notifications') role = (await api.request('personal/profile()')).role;
          updateOptions(status, records.map(stateOf), 'All statuses');
          updateOptions(
            provider,
            records.map((row) => row.provider),
            'All providers',
          );
          render();
          if (kind === 'notifications')
            window.dispatchEvent(new Event('procureflow-notifications'));
        } catch (error) {
          warning.setText(error.message).setVisible(true);
        } finally {
          table.setBusy(false);
        }
      }

      search.attachLiveChange(render);
      status.attachChange(render);
      provider.attachChange(render);
      const content = document.getElementById('content');
      content.textContent = '';
      new App({
        pages: [
          new Page({
            title: config.title,
            content: [
              new VBox({ items: [toolbar, warning, metrics, table] }).addStyleClass(
                'workspace-page workspace-surface',
              ),
            ],
          }),
        ],
      }).placeAt('content');
      load();
    }

    return { open };
  },
);
