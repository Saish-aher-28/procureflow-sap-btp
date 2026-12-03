sap.ui.define(
  [
    'sap/m/Button',
    'sap/m/Dialog',
    'sap/m/Input',
    'sap/m/Label',
    'sap/m/VBox',
    'sap/m/ComboBox',
    'sap/ui/core/Item',
    'sap/m/MessageBox',
    'sap/m/MessageStrip',
    'sap/m/MessageToast',
    'procureflow/shared/Api',
  ],
  function (
    Button,
    Dialog,
    Input,
    Label,
    VBox,
    ComboBox,
    Item,
    MessageBox,
    MessageStrip,
    MessageToast,
    api,
  ) {
    'use strict';

    const fields = {
      Products: [
        ['productCode', 'Product code', true],
        ['productName', 'Product name', true],
        ['description', 'Description'],
        ['category', 'Category', true],
        ['unitPrice', 'Unit price (INR)', true],
        ['supplier_ID', 'Supplier', true],
      ],
      Suppliers: [
        ['supplierCode', 'Supplier code', true],
        ['supplierName', 'Supplier name', true],
        ['contactEmail', 'Email'],
        ['contactPhone', 'Phone'],
        ['address', 'Address'],
      ],
    };

    function refresh(view, context) {
      if (context?.getBinding()?.isA('sap.ui.model.odata.v4.ODataContextBinding'))
        context.getBinding().refresh();
      if (view?.getModel) view.getModel()?.refresh();
    }

    function form(title, inputs, submit, done) {
      const error = new MessageStrip({ type: 'Error', visible: false, showIcon: true });
      const dialog = new Dialog({
        title,
        stretchOnPhone: true,
        contentWidth: '30rem',
        content: new VBox({
          items: [
            error,
            ...inputs.flatMap(({ label, required, control }) => [
              new Label({ text: label, required, labelFor: control }),
              control,
            ]),
          ],
        }).addStyleClass('sapUiSmallMargin'),
        beginButton: new Button({
          text: 'Save',
          type: 'Emphasized',
          press: async () => {
            const data = {};
            let invalid;
            for (const { key, label, required, control } of inputs) {
              data[key] = (
                control.isA('sap.m.ComboBox') ? control.getSelectedKey() : control.getValue()
              ).trim();
              const missing = required && !data[key];
              control.setValueState(missing ? 'Error' : 'None');
              if (missing) {
                control.setValueStateText(label + ' is required.');
                invalid ??= control;
              }
            }
            if (invalid) return invalid.focus();
            dialog.setBusy(true);
            try {
              await submit(data);
              dialog.close();
              done();
            } catch (failure) {
              error.setText(failure.message).setVisible(true);
            } finally {
              dialog.setBusy(false);
            }
          },
        }),
        endButton: new Button({ text: 'Cancel', press: () => dialog.close() }),
        afterClose: () => dialog.destroy(),
      });
      dialog.open();
    }

    async function edit(kind, context, view) {
      try {
        const id = context?.getProperty('ID');
        const path = 'catalog/' + kind + (id ? '(' + id + ')' : '');
        const current = id ? await api.request(path) : {};
        const suppliers =
          kind === 'Products' ? await api.all('catalog/Suppliers?$orderby=supplierName') : [];
        const inputs = fields[kind].map(([key, label, required]) => ({
          key,
          label,
          required,
          control:
            key === 'supplier_ID'
              ? new ComboBox({
                  width: '100%',
                  selectedKey: current[key] ?? '',
                  items: suppliers.map(
                    (supplier) => new Item({ key: supplier.ID, text: supplier.supplierName }),
                  ),
                })
              : new Input({ value: String(current[key] ?? ''), width: '100%' }),
        }));
        const title = (id ? 'Edit ' : 'Create ') + kind.slice(0, -1).toLowerCase();
        form(
          title,
          inputs,
          (data) => {
            if (kind === 'Products') {
              const price = Number(data.unitPrice);
              if (!/^\d+(\.\d{1,2})?$/.test(data.unitPrice) || price <= 0)
                throw new Error('Enter a positive price with up to two decimal places.');
              data.unitPrice = price;
              data.currency = 'INR';
            }
            return api.request(path, id ? 'PATCH' : 'POST', data);
          },
          () => {
            MessageToast.show('Catalog record saved.');
            refresh(view, context);
          },
        );
      } catch (error) {
        MessageBox.error(error.message);
      }
    }

    function toggle(kind, context, view) {
      const id = context?.getProperty('ID');
      if (!id) return;
      const active = !context.getProperty('active');
      MessageBox.confirm(
        active ? 'Activate this catalog record?' : 'Deactivate this catalog record?',
        {
          onClose: async (action) => {
            if (action !== MessageBox.Action.OK) return;
            try {
              await api.request('catalog/' + kind + '(' + id + ')', 'PATCH', { active });
              MessageToast.show(active ? 'Activated.' : 'Deactivated.');
              refresh(view, context);
            } catch (error) {
              MessageBox.error(error.message);
            }
          },
        },
      );
    }

    return {
      createProduct() {
        return edit('Products', null, this);
      },
      createSupplier() {
        return edit('Suppliers', null, this);
      },
      editProduct(context) {
        return edit('Products', context, this);
      },
      editSupplier(context) {
        return edit('Suppliers', context, this);
      },
      toggleProduct(context) {
        return toggle('Products', context, this);
      },
      toggleSupplier(context) {
        return toggle('Suppliers', context, this);
      },
      synchronize() {
        form(
          'Synchronize supplier',
          [
            {
              key: 'supplierCode',
              label: 'Supplier code',
              required: true,
              control: new Input({ maxLength: 20 }),
            },
          ],
          (data) =>
            api.request('catalog/synchronizeSupplier', 'POST', {
              supplierCode: data.supplierCode.toUpperCase(),
            }),
          () => {
            MessageToast.show('Supplier synchronized.');
            refresh(this);
          },
        );
      },
    };
  },
);
