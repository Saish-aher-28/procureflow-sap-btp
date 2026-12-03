using { procureflow as db } from '../../db/schema';

@path: '/odata/v4/employee'
@requires: 'Employee'
service EmployeeService {
  @restrict: [{grant: 'READ', to: 'Employee', where: 'employee.login = $user.id and employee.active = true'}, {grant: ['submitRequest', 'cancelRequest'], to: 'Employee'}]
  @readonly
  entity Requests as projection on db.PurchaseRequests {
    ID, requestNumber, employee : redirected to Identities, product, supplier,
    department, quantity, unitPrice, totalAmount, currency, businessJustification,
    priority, status, currentApprovalLevel, workflowInstanceId, submittedAt,
    completedAt, rejectionReason, createdAt, modifiedAt, version, history,
    case status
      when 'DRAFT' then 'Draft' when 'PENDING_MANAGER' then 'Pending manager'
      when 'PENDING_FINANCE' then 'Pending finance' when 'APPROVED' then 'Approved'
      when 'REJECTED' then 'Rejected' when 'CANCELLED' then 'Cancelled'
      else status end as statusLabel : String(30),
    case when status = 'APPROVED' then 3 when status = 'REJECTED' then 1
      when status in ('PENDING_MANAGER', 'PENDING_FINANCE') then 2 else 0 end as criticality : Integer,
    case when status = 'DRAFT' then true else false end as canSubmit : Boolean,
    case when status in ('DRAFT', 'PENDING_MANAGER', 'PENDING_FINANCE') then true else false end as canCancel : Boolean
  } actions {
    @Core.OperationAvailable: (:in.canSubmit)
    action submitRequest(in : $self, version : Integer, confirmedUnitPrice : Decimal(13,2)) returns Requests;
    @Core.OperationAvailable: (:in.canCancel)
    action cancelRequest(in : $self, comments : String(500)) returns Requests;
  };
  @readonly @restrict: [{grant: 'READ', where: 'login = $user.id'}]
  entity Identities as projection on db.Employees { ID, login, active, fullName, department };
  @readonly
  @restrict: [{grant: 'READ', to: 'Employee', where: 'purchaseRequest.employee.login = $user.id and purchaseRequest.employee.active = true'}]
  entity History as projection on db.ApprovalHistory {
    ID, purchaseRequest, approvalRole, decision, previousStatus, newStatus, comments, timestamp,
    case when approvalRole = 'System' then 'System' else actorDisplayName end as actorName : String(120)
  } order by timestamp asc, ID asc;
  @readonly entity Products as projection on db.Products where active = true and supplier.active = true;
  @readonly entity Suppliers as projection on db.Suppliers where active = true;
  type ApprovalPolicy { automaticThreshold : Decimal(15,2); financeThreshold : Decimal(15,2); }
  function approvalPolicy() returns ApprovalPolicy;
  action createDraft(productID : UUID, supplierID : UUID, quantity : Integer,
    businessJustification : String(1000), priority : db.Priority) returns UUID;
  action editDraft(requestID : UUID, productID : UUID, supplierID : UUID, quantity : Integer,
    businessJustification : String(1000), priority : db.Priority, version : Integer) returns UUID;
}

@path: '/odata/v4/manager'
@requires: 'Manager'
service ManagerService {
  @readonly
  @restrict: [{grant: 'READ', to: 'Manager', where: 'assignedManager.login = $user.id and assignedManager.active = true and submittedAt is not null'}, {grant: ['approveRequest', 'rejectRequest'], to: 'Manager'}]
  entity Requests as projection on db.PurchaseRequests {
    ID, requestNumber, assignedManager : redirected to Identities, department, product : redirected to Products,
    supplier : redirected to Suppliers, quantity, totalAmount, currency, businessJustification,
    employee.fullName as requesterName, priority, status, submittedAt, completedAt, rejectionReason, history,
    case when status = 'PENDING_MANAGER' then true else false end as canDecide : Boolean,
    case status
      when 'DRAFT' then 'Draft' when 'PENDING_MANAGER' then 'Pending manager'
      when 'PENDING_FINANCE' then 'Pending finance' when 'APPROVED' then 'Approved'
      when 'REJECTED' then 'Rejected' when 'CANCELLED' then 'Cancelled'
      else status end as statusLabel : String(30),
    case when status = 'APPROVED' then 3 when status = 'REJECTED' then 1
      when status in ('PENDING_MANAGER', 'PENDING_FINANCE') then 2 else 0 end as criticality : Integer
  } actions {
    @Core.OperationAvailable: (:in.canDecide)
    action approveRequest(in : $self, comments : String(500)) returns Requests;
    @Core.OperationAvailable: (:in.canDecide)
    action rejectRequest(in : $self, comments : String(500) not null) returns Requests;
  };

  @cds.redirection.target: false
  @readonly
  entity PendingRequests as projection on Requests where status = 'PENDING_MANAGER';

  @cds.redirection.target: false
  @readonly
  entity CompletedRequests as projection on Requests where status != 'PENDING_MANAGER';
  @readonly @restrict: [{grant: 'READ', where: 'login = $user.id'}]
  entity Identities as projection on db.Employees { ID, login, active };
  @readonly
  @restrict: [{grant: 'READ', to: 'Manager', where: 'purchaseRequest.assignedManager.login = $user.id and purchaseRequest.assignedManager.active = true and purchaseRequest.submittedAt is not null'}]
  entity History as projection on db.ApprovalHistory {
    ID, purchaseRequest, approvalRole, decision, previousStatus, newStatus, comments, timestamp,
    case when approvalRole = 'System' then 'System' else actorDisplayName end as actorName : String(120)
  } order by timestamp asc, ID asc;
  @readonly entity Products as projection on db.Products excluding { supplier };
  @readonly entity Suppliers as projection on db.Suppliers;
}

@path: '/odata/v4/finance'
@requires: 'Finance'
service FinanceService {
  @readonly
  @restrict: [{grant: 'READ', to: 'Finance', where: 'financeRequired = true and currentApprovalLevel >= 2'}, {grant: ['approveRequest', 'rejectRequest'], to: 'Finance'}]
  entity Requests as projection on db.PurchaseRequests {
    ID, requestNumber, department, product : redirected to Products, supplier : redirected to Suppliers,
    quantity, totalAmount, currency, businessJustification, priority, status, submittedAt, completedAt,
    rejectionReason, employee.fullName as requesterName, financeRequired, currentApprovalLevel, history,
    case when status = 'PENDING_FINANCE' then true else false end as canDecide : Boolean,
    case status
      when 'DRAFT' then 'Draft' when 'PENDING_MANAGER' then 'Pending manager'
      when 'PENDING_FINANCE' then 'Pending finance' when 'APPROVED' then 'Approved'
      when 'REJECTED' then 'Rejected' when 'CANCELLED' then 'Cancelled'
      else status end as statusLabel : String(30),
    case when status = 'APPROVED' then 3 when status = 'REJECTED' then 1
      when status in ('PENDING_MANAGER', 'PENDING_FINANCE') then 2 else 0 end as criticality : Integer
  } actions {
    @Core.OperationAvailable: (:in.canDecide)
    action approveRequest(in : $self, comments : String(500)) returns Requests;
    @Core.OperationAvailable: (:in.canDecide)
    action rejectRequest(in : $self, comments : String(500) not null) returns Requests;
  };

  @cds.redirection.target: false
  @readonly
  entity PendingRequests as projection on Requests where status = 'PENDING_FINANCE';

  @cds.redirection.target: false
  @readonly
  entity CompletedRequests as projection on Requests where status != 'PENDING_FINANCE';
  @readonly
  @restrict: [{grant: 'READ', to: 'Finance', where: 'purchaseRequest.financeRequired = true and purchaseRequest.currentApprovalLevel >= 2'}]
  entity History as projection on db.ApprovalHistory {
    ID, purchaseRequest, approvalRole, decision, previousStatus, newStatus, comments, timestamp,
    case when approvalRole = 'System' then 'System' else actorDisplayName end as actorName : String(120)
  } order by timestamp asc, ID asc;
  @readonly entity Products as projection on db.Products excluding { supplier };
  @readonly entity Suppliers as projection on db.Suppliers;
}

@path: '/odata/v4/catalog'
@requires: 'Admin'
service CatalogService {
  entity Suppliers as projection on db.Suppliers;
  entity Products as projection on db.Products;
  action synchronizeSupplier(supplierCode : String(20) not null) returns Suppliers;
  action reconcileWorkflow(requestID : UUID not null);
  action retrySupplierSync(executionID : UUID not null) returns Suppliers;
  @readonly entity IntegrationExecutions as projection on db.IntegrationExecutions excluding { retryKey };
  @readonly entity WorkflowJobs as select from db.PurchaseRequests as request
    left join db.WorkflowStarts as job on job.requestID = request.ID {
    key request.ID, request.requestNumber, request.workflowInstanceId,
    request.status, job.state, job.updatedAt, job.failure, job.retryCount, job.remoteStatus,
    case when job.state = 'LOCAL' or request.workflowInstanceId like 'local-%'
      then 'CAP local' else 'SAP BPA' end as provider : String(20)
  } where job.requestID is not null or request.workflowInstanceId is not null;
}

@path: '/odata/v4/dashboard'
@requires: 'Admin'
service DashboardService {
  @readonly entity RecentRequests as projection on db.PurchaseRequests {
    ID, requestNumber, department, totalAmount, currency, status, submittedAt, modifiedAt
  };
  @readonly entity Expenditure as select from db.PurchaseRequests {
    key department, key currency, round(sum(totalAmount), 2) as total : Decimal(23,2)
  } where status = 'APPROVED' group by department, currency;
  @readonly entity StatusDistribution as select from db.PurchaseRequests {
    key status, count(*) as count : Integer
  } group by status;
  @readonly entity PendingApprovals as projection on RecentRequests
    where status in ('PENDING_MANAGER', 'PENDING_FINANCE');
  type Summary {
    total : Integer;
    pendingManager : Integer;
    pendingFinance : Integer;
    approved : Integer;
    rejected : Integer;
    approvedExpenditure : Decimal(23,2);
  }
  function summary() returns Summary;
  type DashboardItem {
    ID : UUID; requestNumber : String(40); department : String(80);
    status : db.Status; amount : Decimal(23,2); count : Integer; date : Timestamp;
  }
  type DashboardResult { metrics : Summary; rows : many DashboardItem; }
  function report(section : String(20), department : String(80), fromDate : Date,
    toDate : Date, status : db.Status) returns DashboardResult;
}

@path: '/odata/v4/personal'
@requires: ['Employee', 'Manager', 'Finance', 'Admin']
service PersonalService {
  type Profile { name : String(120); role : db.Role; department : String(80); localDemo : Boolean; }
  function profile() returns Profile;
  @readonly
  @restrict: [{grant: 'READ', where: 'recipient.login = $user.id and recipient.active = true'}]
  entity Notifications as projection on db.Notifications {
    ID, recipient, request.ID as requestID, kind, text, createdAt, readAt
  } order by createdAt desc, ID desc;
  action markRead(notificationID : UUID not null);
  action markAllRead();
}
