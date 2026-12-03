# SAP Build Process Automation tenant specification

Configure a process from the SAP Build Lobby and deploy it to the target environment. This guide describes the process contract. The development session had no SAP Build tenant.

## Process inputs and start request

Use the Workflow API's Create Workflow Instance operation. Supply its full tenant-specific HTTPS URL as `BPA_START_URL`. Set `BPA_DEFINITION_ID` to the definition ID of the deployed process. Use authorized service key values in `BPA_TOKEN_URL`, `BPA_CLIENT_ID` and `BPA_CLIENT_SECRET`. If the API environment requires an API key, grant only instance-start permissions to that key and configure `BPA_API_KEY`.

```json
{
  "definitionId": "<deployed-definition-id>",
  "context": {
    "requestID": "00000000-0000-4000-8000-000000000033",
    "requestNumber": "PR-DEMO-33",
    "requesterLogin": "ravi",
    "managerLogin": "arjun",
    "totalAmount": "50000.01",
    "currency": "INR",
    "financeRequired": true,
    "initialStatus": "PENDING_MANAGER"
  }
}
```

Use text variables for ID, request number, requester, assigned manager, decimal amount and currency, Boolean for finance and text for initial status. CAP snapshots the policy result at submission. CAP starts auxiliary workflows only for requests still awaiting human review. Use the context to show a notification or a link to CAP. CAP closes the auxiliary workflow after its terminal business transition.

## Approval form and synchronization

Use the CAP request number as subject. Display amount, currency, current status, requester identifier and a link into the appropriate Fiori object page. Use the manager login supplied by CAP to resolve the SAP Build task recipient from the configured identity directory. Route finance work to a group with the Finance role. In Fiori, Approve takes optional comments and Reject requires a nonblank reason. The CAP transitions authorize the current human principal and record the audit event.

Treat SAP Build tasks as notifications leading to CAP. Before enabling native SAP Build decision buttons, implement an inbound decision connector using verified end-user token propagation to the existing bound actions, or a separately reviewed callback that verifies task and user identity. Never let the process service key stand in for a human approver. For process status synchronization, add a restricted read-only CAP integration contract, connect it to a BPA wait/timer action, and branch on the latest CAP status after each review. Native SAP Build form decisions and timer-based synchronization require this tenant integration work. Use the CAP Workflow Monitor to inspect or reconcile a known SAP instance.

Release, deploy and test the definition as a tenant developer. Confirm correlation between the CAP request ID and the returned workflow instance ID in process monitoring. Check both threshold boundaries and the cancelled branch before rollout.

CAP persists a workflow start record in the same transaction as submission. A dispatcher claims the record before the outbound request. An ambiguous response marks it for review or leaves it in SENDING if the worker stopped mid-call. Operators must inspect tenant monitoring using the request ID before requeuing or recording the discovered instance ID. Automatic retry of an ambiguous POST could create duplicate workflows.

- [SAP Build REST API authentication and prerequisites](https://help.sap.com/docs/build-process-automation/sap-build-process-automation/using-sap-build-process-automation-apis?locale=en-US)
- [SAP Business Accelerator Hub workflow start operation example](https://api.sap.com/odata/1.0/catalog.svc/Files%28%27a8bd337e-9ffc-4c13-9072-399e57ed3693_Configuration_and_User_Guide_for_Purchase_Requisition_Line_Item_Approval_and_Release%27%29/%24value#page=17)
- [Create an approval form](https://help.sap.com/docs/build-process-automation/sap-build-process-automation/create-approval-form?locale=en-US)

## CAP-owned approval contract

CAP is the sole writer of approval state, approver identity, decision history and notification events. Model the deployed BPA definition as an auxiliary process that links users to the relevant CAP request. Keep native Approve and Reject buttons out of the deployed process until there is a verified user-context contract with CAP. No inbound approval callback is enabled. Replaying a supplier execution or workflow status check cannot create an approval event.

CAP validates eligibility again before dispatch and skips a queued start if the request is already terminal. An atomic state transition claims each job. Only a proven pre-send OAuth failure is retried automatically, up to three times with durable backoff. A timeout after the outbound start may mean SAP created the process, so the outbox moves it to REVIEW. An interrupted send is also moved to REVIEW when its lease expires. An administrator must locate the remote instance using the request correlation in the process monitoring environment before attempting any replay. Automatic discovery of an unknown workflow instance is not available until the tenant exposes and verifies its correlation lookup.

For a known remote instance, the administrator can use **Check SAP status** in ProcureFlow Workflow Monitor. Polling only reconciles operational state. SAP completion does not approve CAP requests. Terminal CAP requests enqueue remote cancellation unless the known remote instance is already terminal. A cancellation racing a start is reconciled after the start response provides the instance ID. Configure OAuth permissions for workflow start, read and update, and any required environment API key. Verify both the collection POST and the instance GET/PATCH against the authorized tenant before enabling the dispatcher for production.

- [SAP BPA API prerequisites](https://help.sap.com/docs/build-process-automation/sap-build-process-automation/using-sap-build-process-automation-apis?locale=en-US)
- [SAP instance lifecycle and cancellation](https://help.sap.com/docs/workflow-capability/workflow-cloud-foundry/status-changes-for-workflow-instances)
- [SAP workflow instance creation](https://help.sap.com/docs/workflow-capability/workflow-cloud-foundry/implement-workflow-instance-start)
- [SAP configuration with instance update](https://help.sap.com/docs/cloud-alm/apis/configuration-steps-for-workflow-api-for-documents)
