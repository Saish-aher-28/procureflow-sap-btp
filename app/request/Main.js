sap.ui.define(
  [
    'sap/m/App',
    'sap/m/Page',
    'sap/m/VBox',
    'sap/m/FlexBox',
    'sap/m/ComboBox',
    'sap/ui/core/ListItem',
    'sap/m/Input',
    'sap/m/TextArea',
    'sap/m/Select',
    'sap/ui/core/Item',
    'sap/m/Label',
    'sap/m/Button',
    'sap/m/MessageStrip',
    'sap/m/Text',
    'sap/m/Title',
    'sap/m/MessageBox',
    'procureflow/shared/Api',
  ],
  function (
    App,
    Page,
    VBox,
    FlexBox,
    ComboBox,
    ListItem,
    Input,
    TextArea,
    Select,
    Item,
    Label,
    Button,
    MessageStrip,
    Text,
    Title,
    MessageBox,
    api,
  ) {
    'use strict';

    const list = '../employee/index.html';
    const requestedDraft = new URLSearchParams(location.search).get('draft');
    const validID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const products = new Map();
    const status = new MessageStrip({ visible: false, showIcon: true });
    const catalogStatus = new MessageStrip({
      visible: true,
      showIcon: true,
      text: 'Loading the product catalog…',
    });
    const retry = new Button({ text: 'Reload catalog', press: load, visible: false });
    const product = new ComboBox({
      width: '100%',
      showSecondaryValues: true,
      filterSecondaryValues: true,
      enabled: false,
      placeholder: 'Search by product name or code',
    });
    const quantity = new Input({ type: 'Number', value: '1' });
    const justification = new TextArea({ rows: 4, width: '100%', maxLength: 1000 });
    const priority = new Select({
      width: '100%',
      selectedKey: 'NORMAL',
      items: ['Low', 'Normal', 'High'].map((text) => new Item({ key: text.toUpperCase(), text })),
    });
    const category = new Text({ text: '—' });
    const description = new Text({ text: '—' });
    const supplier = new Text({ text: '—' });
    const price = new Text({ text: '—' });
    const money = new Text({ text: '—' });
    const estimate = new Title({ level: 'H3', text: '—' });
    const preview = new Text({
      text: 'Select a product and enter a quantity to preview the approval route.',
    });
    const title = new Title({
      level: 'H1',
      text: requestedDraft ? 'Edit purchase request' : 'Create purchase request',
    });
    const draftLabel = new Text({ visible: false });
    const saveButton = new Button({ text: 'Save draft', press: () => save(false), enabled: false });
    const submitButton = new Button({
      text: 'Submit request',
      type: 'Emphasized',
      press: () => save(true),
      enabled: false,
    });
    let draft;
    let policy;
    let dirty = false;
    let processing = false;
    let ready = false;

    const format = (value, currency = 'INR') =>
      new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(Number(value));
    const path = (id) => 'employee/Requests(' + id + ')';
    const get = (route) => api.request('employee/' + route);
    const post = (route, fields) => api.request('employee/' + route, 'POST', fields);

    function message(text, type) {
      status.setText(text).setType(type).setVisible(true);
    }

    window.addEventListener('beforeunload', (event) => {
      if (dirty) event.preventDefault();
    });
    for (const control of [product, quantity, justification, priority])
      control.attachChange(() => {
        dirty = true;
      });
    product.attachSelectionChange(calculate);
    product.attachChange(calculate);
    quantity.attachLiveChange((event) => {
      dirty = true;
      calculate(event.getParameter('value'));
    });
    justification.attachLiveChange(() => {
      dirty = true;
    });

    function calculate(input) {
      const selected = products.get(product.getSelectedKey());
      const count = Number(typeof input === 'string' ? input : quantity.getValue());
      const paise = Math.round(Number(selected?.unitPrice) * 100) * count;
      const valid = selected && Number.isInteger(count) && count > 0 && count <= 1000;
      category.setText(selected?.category ?? '—');
      description.setText(selected?.description ?? '—');
      supplier.setText(selected?.supplier?.supplierName ?? '—');
      price.setText(selected ? format(selected.unitPrice, selected.currency) : '—');
      money.setText(selected?.currency ?? '—');
      estimate.setText(valid ? format(paise / 100, selected.currency) : '—');
      preview.setText(
        valid && policy
          ? paise < Math.round(Number(policy.automaticThreshold) * 100)
            ? 'Automatic approval'
            : paise > Math.round(Number(policy.financeThreshold) * 100)
              ? 'Manager, then Finance'
              : 'Manager approval'
          : 'Select a product and enter a quantity to preview the approval route.',
      );
    }

    function setActions() {
      saveButton.setEnabled(ready && !processing);
      submitButton.setEnabled(ready && !processing);
    }

    function applyDraft(row) {
      draft = row;
      draftLabel.setText(row.requestNumber).setVisible(true);
      saveButton.setText('Update draft');
      product.setSelectedKey(row.product_ID);
      quantity.setValue(String(row.quantity));
      priority.setSelectedKey(row.priority);
      justification.setValue(row.businessJustification ?? '');
      if (!products.has(row.product_ID)) {
        product.setSelectedKey('');
        product.setValue('');
        message(
          'The draft’s product or supplier is no longer active. Choose an available product to continue.',
          'Warning',
        );
      }
    }

    async function load() {
      if (processing) return;
      ready = false;
      setActions();
      retry.setVisible(false);
      product.setEnabled(false);
      catalogStatus.setVisible(true).setText('Loading the product catalog…').setType('Information');
      try {
        const catalog = await api.all(
          'employee/Products?$orderby=productName&$expand=supplier($select=supplierName)',
        );
        products.clear();
        product.destroyItems();
        for (const row of catalog) {
          products.set(row.ID, row);
          product.addItem(
            new ListItem({ key: row.ID, text: row.productName, additionalText: row.productCode }),
          );
        }
        if (!products.size) {
          catalogStatus
            .setText(
              'No active products with an active supplier are available. Ask your catalog administrator, then reload.',
            )
            .setType('Warning');
          retry.setVisible(true);
          return;
        }
        catalogStatus.setVisible(false);
        product.setEnabled(true);
      } catch (error) {
        catalogStatus
          .setText('Could not load the product catalog. ' + error.message)
          .setType('Error');
        retry.setVisible(true);
        return;
      }
      try {
        if (requestedDraft && !validID.test(requestedDraft))
          throw new Error('Open a draft from My Purchase Requests.');
        const [rules, row] = await Promise.all([
          get('approvalPolicy()'),
          (draft?.ID ?? requestedDraft) && api.request(path(draft?.ID ?? requestedDraft)),
        ]);
        policy = rules;
        if (row && row.status !== 'DRAFT')
          throw new Error(
            'Only drafts can be edited. Open this request from My Purchase Requests.',
          );
        if (row) applyDraft(row);
        ready = true;
      } catch (error) {
        message(error.message, 'Error');
        retry.setVisible(true);
      } finally {
        calculate();
        setActions();
      }
    }

    async function save(submit) {
      if (!ready || processing) return;
      status.setVisible(false);
      const selected = products.get(product.getSelectedKey());
      const count = Number(quantity.getValue());
      const issues = [
        [
          product,
          !selected?.supplier_ID || product.getValue() !== selected.productName,
          'Select a product with an active supplier.',
        ],
        [
          quantity,
          !Number.isInteger(count) || count < 1 || count > 1000,
          'Enter a whole number from 1 through 1000.',
        ],
        [justification, !justification.getValue().trim(), 'Enter a business justification.'],
      ];
      for (const [field, invalid, reason] of issues) {
        field.setValueState(invalid ? 'Error' : 'None');
        field.setValueStateText(reason);
      }
      const invalid = issues.find(([, invalid]) => invalid);
      if (invalid) {
        message(invalid[2], 'Error');
        invalid[0].focus();
        return;
      }

      processing = true;
      setActions();
      page.setBusy(true);
      let saved = false;
      try {
        const fields = {
          productID: selected.ID,
          supplierID: selected.supplier_ID,
          quantity: count,
          businessJustification: justification.getValue().trim(),
          priority: priority.getSelectedKey(),
        };
        const result = draft
          ? await post('editDraft', { ...fields, requestID: draft.ID, version: draft.version })
          : await post('createDraft', fields);
        const id = result.value;
        // Keep the generated ID even if the follow-up read fails.
        draft = { ...draft, ID: id };
        saved = true;
        dirty = false;
        draft = await api.request(path(id));
        draftLabel.setText(draft.requestNumber).setVisible(true);
        saveButton.setText('Update draft');
        if (!requestedDraft) history.replaceState(null, '', '?draft=' + id);
        if (!submit) {
          message('Draft saved. ' + draft.requestNumber, 'Success');
          return;
        }
        const current = await get('Products(' + selected.ID + ')').catch((error) => {
          if (error.status === 404)
            throw new Error(
              'This product or its supplier is no longer active. Reload the catalog and choose another product.',
            );
          throw error;
        });
        let confirmedUnitPrice;
        if (Number(current.unitPrice) !== Number(draft.unitPrice)) {
          page.setBusy(false);
          const decision = await new Promise((resolve) =>
            MessageBox.confirm(
              'Unit price changed from ' +
                format(draft.unitPrice) +
                ' to ' +
                format(current.unitPrice) +
                '. Accept the new price to submit.',
              { onClose: resolve },
            ),
          );
          if (decision !== MessageBox.Action.OK) {
            message('Draft saved. ' + draft.requestNumber, 'Information');
            return;
          }
          page.setBusy(true);
          confirmedUnitPrice = current.unitPrice;
        }
        await post('Requests(' + id + ')/EmployeeService.submitRequest', {
          version: draft.version,
          confirmedUnitPrice,
        });
        location.assign(list + '#/Requests(' + id + ')');
      } catch (error) {
        message((saved ? 'Draft saved. ' : '') + error.message, 'Error');
        retry.setVisible(true);
      } finally {
        processing = false;
        page.setBusy(false);
        setActions();
      }
    }

    const field = (text, control, required = false) =>
      new VBox({
        items: [
          new Label({
            text,
            labelFor: required || control === priority ? control : undefined,
            required,
          }),
          control,
        ],
      }).addStyleClass('request-field');
    const group = (className, items) => new VBox({ items }).addStyleClass(className);
    const back = () => location.assign(list);
    const page = new Page({
      showHeader: false,
      content: [
        group('request-layout', [
          new Button({
            text: 'Back to My Requests',
            icon: 'sap-icon://nav-back',
            type: 'Transparent',
            press: back,
          }),
          title,
          draftLabel,
          status,
          new FlexBox({
            wrap: 'Wrap',
            alignItems: 'Start',
            items: [
              group('request-panel request-fields', [
                new Title({ level: 'H2', text: 'Purchase details' }),
                catalogStatus,
                retry,
                field('Product', product, true),
                field('Description', description),
                field('Category', category),
                field('Supplier', supplier),
                new FlexBox({
                  wrap: 'Wrap',
                  items: [field('Quantity', quantity, true), field('Priority', priority)],
                }).addStyleClass('request-inline-fields'),
                field('Business justification', justification, true),
              ]),
              group('request-panel request-summary', [
                new Title({ level: 'H2', text: 'Request summary' }),
                field('Unit price', price),
                field('Currency', money),
                field('Estimated total', estimate),
                field('Approval route', preview),
              ]),
            ],
          }).addStyleClass('request-columns'),
          new FlexBox({
            wrap: 'Wrap',
            justifyContent: 'End',
            items: [new Button({ text: 'Cancel', press: back }), saveButton, submitButton],
          }).addStyleClass('request-actions'),
        ]),
      ],
    });
    document.getElementById('content').textContent = '';
    new App({ pages: [page] }).placeAt('content');
    load();
  },
);
