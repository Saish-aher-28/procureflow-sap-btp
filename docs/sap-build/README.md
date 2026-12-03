# Low-code intake form

Build a form and action project in SAP Build Process Automation. This is a tenant configuration specification.

| Field                  | Binding                                   | Validation                                     |
| ---------------------- | ----------------------------------------- | ---------------------------------------------- |
| Product                | `EmployeeService.Products` ID             | Required, active product with active supplier  |
| Supplier               | Supplier ID derived from selected product | Must match the product                         |
| Quantity               | `createDraft.quantity`                    | Whole number from 1 through 1000               |
| Business justification | `createDraft.businessJustification`       | Required after trimming, up to 1000 characters |
| Priority               | `createDraft.priority`                    | LOW, NORMAL, HIGH                              |
| Estimate               | Unit price times quantity                 | Display only. CAP calculates the booked total. |

Use a SAP Build destination for the CAP OData V4 endpoint and add the OData action to the form process. Generate or import the action contract from the deployed service. The destination must preserve the submitting user's identity, and the user needs the XSUAA Employee role and an active employee record. Verify that the chosen SAP Build form invocation path provides principal propagation. If it runs solely under a technical identity, direct the user to the CAP-backed Fiori form until a user-context connection is configured.

Call `POST /odata/v4/employee/createDraft`, save the returned `value` UUID, and then call `POST /odata/v4/employee/Requests(<UUID>)/EmployeeService.submitRequest` with an empty JSON object. Keep the UUID after successful creation so a failed submit can be retried without creating another draft. Show the returned status on success. For 400, focus the invalid input and show its validation message. For 401/403, ask the user to sign in with the correct account. For 409, refresh the request and display its current state. For transport errors, use the saved UUID to recover the operation.

- [OData destinations for SAP Build actions](https://help.sap.com/docs/build-service/build-service-guide/using-odata-destinations?locale=en-US)
- [Using actions in SAP Build Process Automation](https://help.sap.com/docs/build-process-automation/sap-build-process-automation/set-up-and-use-actions-with-sap-build-process-automation)
