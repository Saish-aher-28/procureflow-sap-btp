# ProcureFlow interview guide

1. **What is SAP BTP?** SAP Business Technology Platform provides runtime, data, identity, integration and application development services. ProcureFlow targets its Cloud Foundry environment.
2. **What does CAP provide?** SAP CAP turns domain and service models into application services with query handling, authorization, database support and OData protocol adapters.
3. **What is CDS?** Core Data Services models entities, types, relationships, queries and metadata. The compiler generates SQL artifacts and service metadata.
4. **Why use both SQLite and HANA?** SQLite gives developers a lightweight database. HANA Cloud supplies a managed multiuser database for target deployment. The CAP model is shared.
5. **Why use OData V4?** It provides a standard query vocabulary for sorting, filtering, expansion and pagination. Fiori Elements consumes the metadata directly.
6. **Where is plain REST used?** CAP calls a vendor-style JSON endpoint for supplier synchronization and a tenant-specific workflow endpoint to initiate cloud workflow instances.
7. **What is SAPUI5?** It is a frontend framework providing UI controls, application lifecycle, models and accessibility behaviors. The draft editor uses its form controls.
8. **What is Fiori Elements?** It uses SAPUI5 templates and service annotations to render list reports and object pages. ProcureFlow defines LineItem, FieldGroup, Facets and action annotations.
9. **Why is the editor a UI5 companion?** The domain persists its own business drafts. The editor invokes validated CAP actions for writes.
10. **What is SAP Integration Suite?** SAP's platform for orchestrating and monitoring exchanges between applications. The supplier iFlow specification uses HTTPS, request-reply and a mapping step.
11. **What is SAP Build Process Automation?** SAP's low-code process and automation service. The ProcureFlow adapter sends a SAP Workflow API start request for a configured tenant process.
12. **What does Destination Service do?** It resolves connection details and authentication configuration by logical name. The supplier provider can use it through the SAP Cloud SDK.
13. **What is XSUAA?** Authorization and Trust Management issues and validates tokens for BTP applications. The production service uses named scopes and role templates.
14. **What is OAuth client credentials?** A technical client exchanges its ID and secret for an access token. It is used for machine-to-machine calls such as starting a process.
15. **Why avoid using machine tokens for human approvals?** A role alone cannot prove a particular person approved a request. CAP checks the persisted person and manager assignment.
16. **What is Cloud Foundry?** The runtime stages applications using buildpacks and binds services. The project targets service, router and database deployer modules.
17. **What is an HDI container?** A deployment boundary for HANA database artifacts that provides isolated schema-level access.
18. **What is an MTA?** A Multi-Target Application packages modules and their dependencies. The descriptor binds existing services and declares the backend destination for the router.
19. **What is a CAP event handler?** Code registered on a CAP request or custom event. The submitRequest handler derives the route and persists its transition.
20. **How is ownership derived?** CAP obtains the login from the authenticated principal and resolves the active employee master record before writes.
21. **How is the manager assigned?** At submit time, the employee's active manager is saved on the purchase request.
22. **How do thresholds work?** Less than INR 10,000 auto-approves. INR 10,000 through 50,000 takes one approval. Above INR 50,000 takes two.
23. **How is arithmetic protected?** The server converts the product price into integer paise with BigInt, multiplies by validated quantity, and returns a decimal string.
24. **How do you stop a duplicate decision?** The update requires the old status and version. Only the successful writer adds a decision row in the same transaction.
25. **What can be cancelled?** The owner can cancel draft, pending-manager and pending-finance requests. Final statuses cannot transition again.
26. **How is rejection handled?** The workflow requires a nonblank reason and stores it both on the request and in the audit decision.
27. **What are the integration failure controls?** Supplier GETs have timeouts and bounded retries. Errors shown to users omit upstream details, and logs include the code and event.
28. **Why use an outbound workflow table?** It persists the intent to call SAP alongside the business transition. A worker claims the job without holding a DB transaction across the network call.
29. **What if the workflow POST times out?** The outcome may be unknown. Operators reconcile by request ID before replaying the start.
30. **How do you test approval and security together?** The Jest CAP suite starts the OData adapter with an isolated SQLite database, sends requests as different users and checks responses and decisions.
31. **What does CI check?** It installs dependencies, scans for secrets, runs code checks, compiles CDS, runs Jest and packages frontend and coverage outputs.
32. **What remains for cloud activation?** HANA, XSUAA, Integration Suite and Build Process Automation require platform configuration and integration testing.
33. **How does the dashboard stay current?** CAP derives counts and grouped approved totals from stored purchase requests. A fresh read reflects the latest committed transition.
34. **How are seed identities kept out of productive data?** CAP loads fictional CSVs from the test data directory in local execution. The production deployment expects its own employee directory input.

## Enterprise procurement discussion

**Why revalidate at submission?** Draft data can become stale when administrators deactivate a supplier or product. CAP resolves the current relationship and checks both active flags, quantity, justification and actor eligibility. A price change requires the current version and exact proposed unit price so a later catalog change cannot silently alter the amount. Submitted snapshots preserve historical spend.

**How do retries avoid duplicate events?** A status-and-version condition guards each transition. Its history, notifications and outbox rows are written in one transaction. Notification keys identify the recipient and event. A retry of a completed decision fails the transition guard. The BPA worker retries failures that happened before sending the POST and quarantines ambiguous sends.

**What is SAP-native here?** Five applications use Fiori Elements templates over CAP OData V4. The request form, dashboard, notifications and monitors use SAPUI5. The code compiles its HANA model for HDI. Local tests use SQLite and a supplier fixture HTTP handler. Production uses XSUAA, with CAP as the authority for human decisions even when SAP BPA hosts an auxiliary process.

**What evidence is still needed?** Re-run Playwright with an available Chromium binary, UI5 runtime and listening sockets, then test the fresh MTAR in an authenticated SAP BTP space. The in-process Jest suite exercises CAP and SQLite and uses mocked SAP workflow responses.
