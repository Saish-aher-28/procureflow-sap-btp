sap.ui.define(
  [
    'sap/m/App',
    'sap/m/Page',
    'sap/m/VBox',
    'sap/m/List',
    'sap/m/FeedListItem',
    'sap/m/MessageStrip',
    'sap/m/ObjectStatus',
    'sap/m/Title',
    'procureflow/shared/Api',
  ],
  function (App, Page, VBox, List, FeedListItem, MessageStrip, ObjectStatus, Title, api) {
    'use strict';

    const params = new URLSearchParams(location.search);
    const scope = params.get('scope');
    const id = params.get('id') ?? '';
    const roleScopes = ['employee', 'manager', 'finance'];
    const valid =
      roleScopes.includes(scope) && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id);
    const statusLabels = {
      DRAFT: 'Draft',
      PENDING_MANAGER: 'Pending manager',
      PENDING_FINANCE: 'Pending finance',
      APPROVED: 'Approved',
      REJECTED: 'Rejected',
      CANCELLED: 'Cancelled',
    };
    const labels = {
      SUBMIT: 'Submitted',
      AUTO_APPROVE: 'Automatically approved',
      APPROVE: 'Approved',
      REJECT: 'Rejected',
      CANCEL: 'Cancelled',
    };
    const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    const detail = scope + '/Requests(' + id + ')';
    const list = new List({ noDataText: 'No approval events yet.' });
    const title = new Title({ level: 'H2' });
    const current = new ObjectStatus();
    const error = new MessageStrip({ type: 'Error', showIcon: true, visible: false });
    const view = new Page({
      title: 'Approval timeline',
      showNavButton: true,
      navButtonPress: () =>
        location.assign(valid ? '../' + scope + '/index.html#/Requests(' + id + ')' : '/ui/'),
      content: [
        new VBox({ items: [error, title, current, list] }).addStyleClass(
          'workspace-page workspace-surface',
        ),
      ],
    });
    document.getElementById('content').textContent = '';
    new App({ pages: [view] }).placeAt('content');

    async function load() {
      if (!valid) {
        error.setText('Open an approval timeline from a request.').setVisible(true);
        return;
      }
      view.setBusy(true);
      try {
        const request = await api.request(detail);
        title.setText(request.requestNumber);
        current.setText('Current stage · ' + statusLabels[request.status]);
        current.setState(
          request.status === 'APPROVED'
            ? 'Success'
            : request.status === 'REJECTED'
              ? 'Error'
              : 'Information',
        );
        const history = await api.all(detail + '/history?$orderby=timestamp asc,ID asc');
        for (const event of history)
          list.addItem(
            new FeedListItem({
              showIcon: false,
              sender: event.actorName || event.approvalRole,
              senderActive: false,
              timestamp: dates.format(new Date(event.timestamp)),
              info: event.approvalRole,
              text:
                labels[event.decision] +
                ' · ' +
                statusLabels[event.previousStatus] +
                ' → ' +
                statusLabels[event.newStatus] +
                (event.comments ? '\n' + event.comments : ''),
            }),
          );
      } catch (failure) {
        error.setText(failure.message).setVisible(true);
      } finally {
        view.setBusy(false);
      }
    }
    load();
  },
);
