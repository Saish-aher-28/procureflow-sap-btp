namespace procureflow;

using { cuid, managed } from '@sap/cds/common';

type Role : String(10) enum { Employee; Manager; Finance; Admin; }
type Status : String(20) enum {
  DRAFT;
  PENDING_MANAGER;
  PENDING_FINANCE;
  APPROVED;
  REJECTED;
  CANCELLED;
}
type Priority : String(10) enum { LOW; NORMAL; HIGH; }
type Decision : String(20) enum { SUBMIT; AUTO_APPROVE; APPROVE; REJECT; CANCEL; }

@assert.unique.code: [employeeCode]
@assert.unique.login: [login]
entity Employees : cuid, managed {
  employeeCode : String(20) not null;
  login : String(255) not null;
  fullName : String(120) not null;
  email : String(255) not null;
  department : String(80) not null;
  role : Role not null;
  manager : Association to Employees;
  active : Boolean not null default true;
}

@assert.unique.code: [supplierCode]
entity Suppliers : cuid {
  supplierCode : String(20) not null;
  supplierName : String(120) not null;
  contactEmail : String(255);
  contactPhone : String(40);
  address : String(255);
  active : Boolean not null default true;
}

@assert.unique.code: [productCode]
entity Products : cuid {
  productCode : String(20) not null;
  productName : String(120) not null;
  description : String(255);
  category : String(60) not null;
  unitPrice : Decimal(13,2) not null;
  currency : String(3) not null default 'INR';
  supplier : Association to Suppliers not null;
  active : Boolean not null default true;
}

@assert.unique.number: [requestNumber]
entity PurchaseRequests : cuid, managed {
  requestNumber : String(40) not null;
  employee : Association to Employees not null;
  assignedManager : Association to Employees;
  product : Association to Products not null;
  supplier : Association to Suppliers not null;
  department : String(80) not null;
  quantity : Integer not null;
  unitPrice : Decimal(13,2) not null;
  totalAmount : Decimal(15,2) not null;
  currency : String(3) not null default 'INR';
  businessJustification : String(1000) not null;
  priority : Priority not null default 'NORMAL';
  status : Status not null default 'DRAFT';
  currentApprovalLevel : Integer not null default 0;
  financeRequired : Boolean not null default false;
  workflowInstanceId : String(120);
  submittedAt : Timestamp;
  completedAt : Timestamp;
  rejectionReason : String(500);
  version : Integer not null default 0;
  history : Composition of many ApprovalHistory on history.purchaseRequest = $self;
}

entity ApprovalHistory : cuid {
  purchaseRequest : Association to PurchaseRequests not null;
  approver : Association to Employees;
  approvalRole : String(12) not null;
  actorDisplayName : String(120);
  decision : Decision not null;
  previousStatus : Status not null;
  newStatus : Status not null;
  comments : String(500);
  timestamp : Timestamp not null;
}

entity WorkflowStarts {
  key requestID : UUID;
  state : String(15) not null;
  context : LargeString not null;
  updatedAt : Timestamp not null;
  retryCount : Integer default 0;
  nextAttemptAt : Timestamp;
  remoteStatus : String(20);
  failure : String(160);
}

@assert.unique.delivery: [transitionID, recipient, kind]
entity Notifications : cuid {
  recipient : Association to Employees not null;
  request : Association to PurchaseRequests not null;
  transitionID : UUID not null;
  kind : String(32) not null;
  text : String(160) not null;
  createdAt : Timestamp not null;
  readAt : Timestamp;
}

@assert.unique.retry: [retryKey]
entity IntegrationExecutions : cuid {
  retryKey : UUID not null;
  integrationName : String(60) not null;
  supplierCode : String(20) not null;
  provider : String(20) not null;
  startedAt : Timestamp not null;
  completedAt : Timestamp;
  durationMs : Integer;
  responseStatus : Integer;
  outcome : String(16) not null;
  retryCount : Integer default 0;
  errorSummary : String(160);
}
