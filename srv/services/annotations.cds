using { EmployeeService as E, ManagerService as M, FinanceService as F } from './procurement';

annotate E.Requests with @(
  cds.search: { requestNumber, department, businessJustification, product.productName },
  UI.HeaderInfo: { TypeName: 'Purchase request', TypeNamePlural: 'Purchase requests',
    Title: { Value: requestNumber }, Description: { Value: statusLabel } },
  UI.SelectionFields: [status, priority, department],
  UI.LineItem: [
    { Value: requestNumber, Label: 'Request' }, { Value: product.productName, Label: 'Product' },
    { Value: quantity, Label: 'Quantity' }, { Value: totalAmount, Label: 'Estimated amount' },
    { Value: priority, Label: 'Priority' }, { Value: statusLabel, Label: 'Status', Criticality: criticality }
  ],
  UI.Identification: [
    { $Type: 'UI.DataFieldForAction', Action: 'EmployeeService.cancelRequest', Label: 'Cancel request', ![@UI.Hidden]: (not canCancel) }
  ],
  UI.FieldGroup #Details: { Data: [
    { Value: product.productName, Label: 'Product' }, { Value: supplier.supplierName, Label: 'Supplier' },
    { Value: quantity, Label: 'Quantity' }, { Value: unitPrice, Label: 'Unit price' },
    { Value: totalAmount, Label: 'Estimated amount' }, { Value: priority, Label: 'Priority' },
    { Value: businessJustification, Label: 'Business justification' },
    { Value: rejectionReason, Label: 'Rejection reason', ![@UI.Hidden]: (status != 'REJECTED') }
  ] },
  UI.Facets: [
    { $Type: 'UI.ReferenceFacet', Label: 'Request details', Target: '@UI.FieldGroup#Details' },
    { $Type: 'UI.ReferenceFacet', Label: 'Approval history', Target: 'history/@UI.LineItem' }
  ]
);

annotate E.Requests with {
  totalAmount @Measures.ISOCurrency: currency;
  unitPrice @Measures.ISOCurrency: currency;
  product @Common.ValueList: { CollectionPath: 'Products', Parameters: [
    { $Type: 'Common.ValueListParameterInOut', LocalDataProperty: product_ID, ValueListProperty: 'ID' },
    { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'productName' }
  ] };
  supplier @Common.ValueList: { CollectionPath: 'Suppliers', Parameters: [
    { $Type: 'Common.ValueListParameterInOut', LocalDataProperty: supplier_ID, ValueListProperty: 'ID' },
    { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'supplierName' }
  ] };
};

annotate M.Requests with @(
  cds.search: { requestNumber, department, businessJustification, product.productName },
  UI.HeaderInfo: { TypeName: 'Purchase request', TypeNamePlural: 'Purchase requests',
    Title: { Value: requestNumber }, Description: { Value: statusLabel } },
  UI.SelectionFields: [status, priority, department],
  UI.LineItem: [
    { Value: requestNumber, Label: 'Request' }, { Value: product.productName, Label: 'Product' },
    { Value: department, Label: 'Department' }, { Value: totalAmount, Label: 'Amount' },
    { Value: submittedAt, Label: 'Submitted' }, { Value: statusLabel, Label: 'Status', Criticality: criticality }
  ],
  UI.Identification: [
    { $Type: 'UI.DataFieldForAction', Action: 'ManagerService.approveRequest', Label: 'Approve', ![@UI.Hidden]: (not canDecide) },
    { $Type: 'UI.DataFieldForAction', Action: 'ManagerService.rejectRequest', Label: 'Reject', ![@UI.Hidden]: (not canDecide) }
  ],
  UI.FieldGroup #Details: { Data: [
    { Value: product.productName, Label: 'Product' }, { Value: supplier.supplierName, Label: 'Supplier' },
    { Value: quantity, Label: 'Quantity' }, { Value: totalAmount, Label: 'Amount' },
    { Value: requesterName, Label: 'Requester' }, { Value: department, Label: 'Department' },
    { Value: priority, Label: 'Priority' }, { Value: submittedAt, Label: 'Submitted' },
    { Value: statusLabel, Label: 'Approval stage', Criticality: criticality },
    { Value: businessJustification, Label: 'Business justification' },
    { Value: rejectionReason, Label: 'Rejection reason', ![@UI.Hidden]: (status != 'REJECTED') }
  ] },
  UI.Facets: [
    { $Type: 'UI.ReferenceFacet', Label: 'Request details', Target: '@UI.FieldGroup#Details' },
    { $Type: 'UI.ReferenceFacet', Label: 'Approval history', Target: 'history/@UI.LineItem' }
  ]
);

annotate M.Requests with { totalAmount @Measures.ISOCurrency: currency; };

annotate F.Requests with @(
  cds.search: { requestNumber, department, businessJustification, product.productName },
  UI.HeaderInfo: { TypeName: 'Purchase request', TypeNamePlural: 'Purchase requests',
    Title: { Value: requestNumber }, Description: { Value: statusLabel } },
  UI.SelectionFields: [status, priority, department],
  UI.LineItem: [
    { Value: requestNumber, Label: 'Request' }, { Value: product.productName, Label: 'Product' },
    { Value: department, Label: 'Department' }, { Value: totalAmount, Label: 'Amount' },
    { Value: submittedAt, Label: 'Submitted' }, { Value: statusLabel, Label: 'Status', Criticality: criticality }
  ],
  UI.Identification: [
    { $Type: 'UI.DataFieldForAction', Action: 'FinanceService.approveRequest', Label: 'Approve', ![@UI.Hidden]: (not canDecide) },
    { $Type: 'UI.DataFieldForAction', Action: 'FinanceService.rejectRequest', Label: 'Reject', ![@UI.Hidden]: (not canDecide) }
  ],
  UI.FieldGroup #Details: { Data: [
    { Value: product.productName, Label: 'Product' }, { Value: supplier.supplierName, Label: 'Supplier' },
    { Value: quantity, Label: 'Quantity' }, { Value: totalAmount, Label: 'Amount' },
    { Value: requesterName, Label: 'Requester' }, { Value: department, Label: 'Department' },
    { Value: priority, Label: 'Priority' }, { Value: submittedAt, Label: 'Submitted' },
    { Value: statusLabel, Label: 'Approval stage', Criticality: criticality },
    { Value: businessJustification, Label: 'Business justification' },
    { Value: rejectionReason, Label: 'Rejection reason', ![@UI.Hidden]: (status != 'REJECTED') }
  ] },
  UI.Facets: [
    { $Type: 'UI.ReferenceFacet', Label: 'Request details', Target: '@UI.FieldGroup#Details' },
    { $Type: 'UI.ReferenceFacet', Label: 'Approval history', Target: 'history/@UI.LineItem' }
  ]
);

annotate F.Requests with { totalAmount @Measures.ISOCurrency: currency; };

annotate E.Requests with {
  status @title: 'Status' @Common.Text: statusLabel @UI.TextArrangement: #TextOnly;
  priority @title: 'Priority';
  department @title: 'Department';
};

annotate E.History with @UI.LineItem: [
  { Value: timestamp, Label: 'Date and time' }, { Value: actorName, Label: 'Actor' }, { Value: approvalRole, Label: 'Role' },
  { Value: decision, Label: 'Decision' }, { Value: previousStatus, Label: 'Previous status' },
  { Value: newStatus, Label: 'New status' }, { Value: comments, Label: 'Comments' }
];

annotate M.Requests with {
  status @title: 'Status' @Common.Text: statusLabel @UI.TextArrangement: #TextOnly;
  priority @title: 'Priority';
  department @title: 'Department';
};

annotate M.History with @UI.LineItem: [
  { Value: timestamp, Label: 'Date and time' }, { Value: actorName, Label: 'Actor' }, { Value: approvalRole, Label: 'Role' },
  { Value: decision, Label: 'Decision' }, { Value: previousStatus, Label: 'Previous status' },
  { Value: newStatus, Label: 'New status' }, { Value: comments, Label: 'Comments' }
];

annotate F.Requests with {
  status @title: 'Status' @Common.Text: statusLabel @UI.TextArrangement: #TextOnly;
  priority @title: 'Priority';
  department @title: 'Department';
};

annotate F.History with @UI.LineItem: [
  { Value: timestamp, Label: 'Date and time' }, { Value: actorName, Label: 'Actor' }, { Value: approvalRole, Label: 'Role' },
  { Value: decision, Label: 'Decision' }, { Value: previousStatus, Label: 'Previous status' },
  { Value: newStatus, Label: 'New status' }, { Value: comments, Label: 'Comments' }
];

annotate E.Requests with actions {
  submitRequest @Common.SideEffects: { TargetEntities: [in.history] };
  cancelRequest @Common.SideEffects: { TargetEntities: [in.history] };
};

annotate M.Requests with actions {
  approveRequest @Common.SideEffects: { TargetEntities: [in.history] };
  rejectRequest @Common.SideEffects: { TargetEntities: [in.history] } (comments @title: 'Rejection reason');
};

annotate F.Requests with actions {
  approveRequest @Common.SideEffects: { TargetEntities: [in.history] };
  rejectRequest @Common.SideEffects: { TargetEntities: [in.history] } (comments @title: 'Rejection reason');
};

using { CatalogService as C } from './procurement';

annotate C.Products with @(
  UI.CreateHidden: true, UI.UpdateHidden: true, UI.DeleteHidden: true,
  cds.search: { productCode, productName, category, description },
  UI.HeaderInfo: { TypeName: 'Product', TypeNamePlural: 'Products', Title: { Value: productName }, Description: { Value: productCode } },
  UI.SelectionFields: [category, supplier, active],
  UI.LineItem: [
    { Value: productCode, Label: 'Product code' }, { Value: productName, Label: 'Product' },
    { Value: category, Label: 'Category' }, { Value: supplier.supplierName, Label: 'Supplier' },
    { Value: unitPrice, Label: 'Unit price' }, { Value: active, Label: 'Active' }
  ],
  UI.FieldGroup #Details: { Data: [
    { Value: productCode, Label: 'Product code' }, { Value: productName, Label: 'Product' },
    { Value: description, Label: 'Description' }, { Value: category, Label: 'Category' },
    { Value: supplier.supplierName, Label: 'Supplier' }, { Value: unitPrice, Label: 'Unit price' },
    { Value: currency, Label: 'Currency' }, { Value: active, Label: 'Active' }
  ] },
  UI.Facets: [{ $Type: 'UI.ReferenceFacet', Label: 'Product details', Target: '@UI.FieldGroup#Details' }]
);
annotate C.Products with {
  unitPrice @Measures.ISOCurrency: currency;
  supplier @Common.ValueList: { CollectionPath: 'Suppliers', Parameters: [
    { $Type: 'Common.ValueListParameterInOut', LocalDataProperty: supplier_ID, ValueListProperty: 'ID' },
    { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'supplierName' }
  ] };
};

annotate C.Suppliers with @(
  UI.CreateHidden: true, UI.UpdateHidden: true, UI.DeleteHidden: true,
  cds.search: { supplierCode, supplierName, contactEmail, address },
  UI.HeaderInfo: { TypeName: 'Supplier', TypeNamePlural: 'Suppliers', Title: { Value: supplierName }, Description: { Value: supplierCode } },
  UI.SelectionFields: [supplierCode, supplierName, active],
  UI.LineItem: [
    { Value: supplierCode, Label: 'Supplier code' }, { Value: supplierName, Label: 'Supplier' },
    { Value: contactEmail, Label: 'Email' }, { Value: contactPhone, Label: 'Phone' },
    { Value: active, Label: 'Active' }
  ],
  UI.FieldGroup #Details: { Data: [
    { Value: supplierCode, Label: 'Supplier code' }, { Value: supplierName, Label: 'Supplier' },
    { Value: contactEmail, Label: 'Email' }, { Value: contactPhone, Label: 'Phone' },
    { Value: address, Label: 'Address' }, { Value: active, Label: 'Active' }
  ] },
  UI.Facets: [{ $Type: 'UI.ReferenceFacet', Label: 'Supplier details', Target: '@UI.FieldGroup#Details' }]
);
