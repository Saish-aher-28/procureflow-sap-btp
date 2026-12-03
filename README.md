# ProcureFlow – SAP BTP Purchase Request & Approval System

ProcureFlow gives employees a place to submit equipment and software requests and gives approvers a traceable queue. It models a fictional INR-based procurement policy with automatic approval, assigned-manager review, finance review, cancellation and an approval audit trail.

## Architecture

```mermaid
flowchart LR
    Browser["Fiori launchpad and SAPUI5 workspaces"] --> CAP["SAP CAP OData V4"]
    Browser --> Session["Local demo cookie or XSUAA via Approuter"]
    Session --> CAP
    CAP --> Transactions["Policy, authorization and conditional writes"]
    Transactions --> SQLiteHANA["SQLite locally / HDI-managed HANA in Cloud Foundry"]
    Transactions --> Outbox["Workflow dispatch and in-app notifications"]
    CAP --> Supplier["Supplier adapter and execution monitor"]
    Supplier --> LocalHTTP["Local HTTP fixture service"]
    Supplier --> CloudHTTP["SAP Destination or OAuth endpoint for Integration Suite"]
    Outbox --> BPA["SAP BPA notification process in cloud mode"]
```

```mermaid
erDiagram
    EMPLOYEES ||--o{ EMPLOYEES : manages
    EMPLOYEES ||--o{ PURCHASE_REQUESTS : owns
    EMPLOYEES o|--o{ PURCHASE_REQUESTS : reviews
    SUPPLIERS ||--o{ PRODUCTS : provides
    PRODUCTS ||--o{ PURCHASE_REQUESTS : requested
    SUPPLIERS ||--o{ PURCHASE_REQUESTS : fulfills
    PURCHASE_REQUESTS ||--o{ APPROVAL_HISTORY : records
    EMPLOYEES ||--o{ NOTIFICATIONS : receives
    PURCHASE_REQUESTS ||--o{ NOTIFICATIONS : concerns
    PURCHASE_REQUESTS ||--o| WORKFLOW_STARTS : coordinates
    INTEGRATION_EXECUTIONS { uuid ID PK }
```

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> APPROVED: Submit below INR 10,000
    DRAFT --> PENDING_MANAGER: Submit from INR 10,000
    PENDING_MANAGER --> APPROVED: Manager approves through INR 50,000
    PENDING_MANAGER --> PENDING_FINANCE: Manager approves above INR 50,000
    PENDING_FINANCE --> APPROVED: Finance approves
    PENDING_MANAGER --> REJECTED: Manager rejects
    PENDING_FINANCE --> REJECTED: Finance rejects
    DRAFT --> CANCELLED: Employee cancels
    PENDING_MANAGER --> CANCELLED: Employee cancels
    PENDING_FINANCE --> CANCELLED: Employee cancels
```

The eight persistent CDS entities use internal UUIDs. New purchase requests also get a readable reference. CAP validates active catalog data and eligibility at submission. It computes authoritative amounts in integer paise, preserves a draft's existing price for the same product, and requires the current draft version plus an explicit new unit price when the catalog price changes. After submission, later catalog changes leave the recorded amount intact. Status/version guards protect concurrent writes. Approval history, notifications and workflow scheduling share the business transaction.

## Run locally or in Google Cloud Shell

Use Node.js 24 LTS and npm. Dependency installation and the default SAPUI5 bootstrap need network access. No SAP account or credentials are needed to use the local mock services.

```sh
cd ~/procureflow-sap-btp
nvm install
nvm use
npm ci
npm start
```

Open Cloud Shell Web Preview on port **8080** and navigate to `/ui/`. CAP binds to all interfaces on `PORT`. The supplier mock binds to loopback on `SUPPLIER_PORT`, default 8081. Use Web Preview only within your authenticated Cloud Shell session.

The default database is in memory and is initialized with the fictional CSV files in `test/data`. For a persistent local file, run `npm run db:init` and then `PERSIST_DB=1 npm start`. For separate processes run `npm run start:mock` and `PORT=8080 npm run start:cap`.

| Role     | Usernames    | Password |
| -------- | ------------ | -------- |
| Employee | asha, ravi   | demo     |
| Manager  | meera, arjun | demo     |
| Finance  | tara         | demo     |
| Admin    | dev          | demo     |

Asha reports to Meera and Ravi reports to Arjun. In the employee workspace, choose **Create Purchase Request**, select **Engineering laptop** and submit. Use **Switch account** to sign in as Meera and approve from **My Inbox**, then sign in as Tara and approve from **Finance Inbox**. Sign in as the employee to see the request and its chronological history. Sign in as Admin to see the resulting dashboard totals. The docking station, design subscription, standing desk and laptop exercise the four exact threshold values.

| Role               | Workspace routes under `/ui/`                                                                                                            |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Everyone signed in | Launchpad at `index.html`, `notifications/index.html` and authorized request history at `timeline/index.html?scope=…&id=…`               |
| Employee           | `employee/index.html` for the List Report and `#/Requests(<UUID>)` for detail. `request/index.html?draft=<UUID>` opens a specific draft. |
| Manager            | `manager/index.html` with pending and reviewed tabs, and `#/Completed` for the reviewed view.                                            |
| Finance            | `finance/index.html` with pending and completed tabs, and `#/Completed` for the completed view.                                          |
| Admin              | `dashboard/index.html`, `products/index.html`, `suppliers/index.html`, `integration/index.html`, `workflow/index.html`                   |

Employee, Manager, Finance, Products and Suppliers use SAP Fiori Elements List Report and Object Page components. The editor, dashboard, timeline, notifications and monitors use SAPUI5 controls. The Integration Monitor records ProcureFlow's supplier operations, including local fixture calls. Tenant-level iFlow monitoring remains in SAP Integration Suite.

Local demo sign-in uses a one-hour, HttpOnly, SameSite=Strict server-side session, with Secure cookies over HTTPS and same-origin checks for browser mutations. Logout and failed identity switches revoke the previous session. Demo endpoints and CAP mock authentication are disabled in production, which uses XSUAA and Approuter CSRF protection. Keep demo access inside authenticated Cloud Shell Web Preview. Avoid public tunnels.

[Prior manager capture](docs/screenshots/manager-approved.png) · [Prior finance capture](docs/screenshots/finance-approved.png) · [Prior dashboard capture](docs/screenshots/management-dashboard.png). These captures predate the workspace changes. See the audit for the current screenshot collection command.

## API overview

All workspaces use `/odata/v4`. Open a service's `$metadata` to discover its complete OData V4 schema.

| Path                                                                                        | Operations                                            | Role     |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------- | -------- |
| `/employee/Requests`                                                                        | Own requests, history, bound submit and cancel        | Employee |
| `/employee/createDraft`, `/employee/editDraft`, `/employee/approvalPolicy()`                | Validated draft actions and policy thresholds         | Employee |
| `/manager/Requests`                                                                         | Assigned submitted requests, bound approve and reject | Manager  |
| `/finance/Requests`                                                                         | Finance-level requests, bound approve and reject      | Finance  |
| `/catalog/Suppliers`, `/catalog/Products`                                                   | Catalog CRUD                                          | Admin    |
| `/catalog/synchronizeSupplier`, `/catalog/retrySupplierSync`                                | Supplier lookup, upsert and controlled retry          | Admin    |
| `/dashboard/summary()`, `/dashboard/Expenditure`                                            | Request counts and approved spend                     | Admin    |
| `/dashboard/PendingApprovals`, `/dashboard/StatusDistribution`, `/dashboard/RecentRequests` | Read-only reporting                                   | Admin    |

| `/catalog/IntegrationExecutions`, `/catalog/WorkflowJobs`, `/catalog/reconcileWorkflow` | Sanitized monitors and known-instance status check | Admin |
| `/dashboard/report(section=…,department=…,fromDate=…,toDate=…,status=…)` | Shared filters for KPIs, recent and pending lists, distribution and spend | Admin |
| `/personal/profile()`, `/personal/Notifications`, `/personal/markRead`, `/personal/markAllRead` | Current identity and recipient-scoped notifications | Signed-in workspace roles |

The local session API is `GET /demo/config` and `GET`, `POST`, or `DELETE /demo/session`. Bound employee submit accepts optional `version` and `confirmedUnitPrice`; both are required to accept a changed unit price. API clients must send the current version to check what the user actually reviewed.

```sh
curl -fsS -u asha:demo 'http://localhost:8080/odata/v4/employee/$metadata'
curl -fsS -u dev:demo 'http://localhost:8080/odata/v4/dashboard/summary()'
```

Import the Postman collection and environment from `postman/` and run the collection in order. For direct local API calls, use the demonstration credentials as HTTP Basic auth. The browser sign-in uses a short-lived, local-only demo session to pass those same credentials into CAP mock auth. Production uses XSUAA and application-router CSRF protection.

## Verification and CI

```sh
npm run check:secrets
npm run lint
npm run format:check
npm run compile
npm test
npm run build:frontend
npx playwright install chromium
npm run test:browser
npm run preflight
npm run build:mta
```

To bundle the framework for offline use after downloading its dependencies, run `npm run build:frontend:offline` and copy `dist/ui/resources` to `app/resources`. The bootstrap uses the same-origin runtime if it finds it. The default uses the SAPUI5 CDN.

The networked Jest suite starts both services with ephemeral SQLite data. In environments that forbid listening sockets, use `PROCUREFLOW_IN_PROCESS_TESTS=1 npm test` to run the same CAP/HTTP tests through an in-process stream. This executes the OData adapter, mock authentication, CDS services and SQLite with no listening sockets. Its SAP BPA tests replace external responses with fixtures.

The in-process run passed 46 Jest tests, with 81.94% statement, 72.45% branch, 87.50% function and 85.00% line coverage. The 15 discovered Playwright tests await browser execution. The environment and reproduction details are recorded in [PROJECT_AUDIT.md](PROJECT_AUDIT.md). The prior [dependency audit](docs/audit/README.md) records three high-severity workspace package entries, including one in the workspace production subset. Re-run both audit scopes on a network-enabled host to refresh those findings.

## Deployment and activation

The MTA descriptor packages a CAP service, HDI database deployer and SAP Approuter. It references existing service instances. The new entities are included in the production CDS model and use the existing role scopes and Approuter forwarding rules. The archive predating this revision is historical. Build a fresh archive before deploying these changes.

SAP BTP Trial was unavailable. Tenant setup requires Cloud Foundry, HANA HDI, XSUAA role collections, a Destination or authorized OAuth endpoint for the supplier iFlow, and an SAP BPA definition. CAP remains authoritative for human decisions in both modes. In cloud mode the dispatcher can start an auxiliary BPA process, stop it when CAP reaches a terminal state, and reconcile known instance status. Ambiguous sends require operator review and are never replayed blindly. Tenant definition, process credentials, external correlation recovery and native SAP Build intake remain tenant work.

For an existing persistent SQLite demo, back up the database and plan a schema upgrade before using the new version. The default in-memory database is rebuilt from fixtures at startup. Use a new disposable database to test upgrades and keep your original data intact.

- [SAP BTP deployment and credential setup](docs/deployment/README.md)
- [Integration Suite iFlow and optional API Hub sandbox](docs/integration-suite/README.md)
- [SAP Build Process Automation specification](docs/process-automation/README.md)
- [SAP Build form specification](docs/sap-build/README.md)
- [Architecture notes](docs/architecture/README.md)
- [Interview guide](docs/INTERVIEW_GUIDE.md)
- [Resume bullets](docs/RESUME.md)

Dependency families follow the SAP CAP 10 compatibility matrix. SAPUI5 1.136 is a maintained line. See the official documentation for the chosen runtime and deployment contracts. [SAP CAP 10 release and dependency matrix](https://cap.cloud.sap/docs/releases/2026/jun26) · [SAPUI5 maintenance overview](https://ui5.sap.com/versionoverview.html) · [SAP Cloud Foundry deployment guide](https://cap.cloud.sap/docs/guides/deploy/to-cf)
