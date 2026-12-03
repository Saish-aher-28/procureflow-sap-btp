# Architecture decisions

- CAP is the system of record. OData endpoints share one domain model and use the same workflow handlers for UI and HTTP callers.
- Requests snapshot the assigned manager and finance-routing flag at submission. Editing a draft refreshes its price from the catalog.
- Fiori Elements presents the saved business objects and actions. A SAPUI5 form invokes explicit CAP actions to create and edit business drafts.
- A conditional update by ID, version and status guards transitions. Only a successful update can record history or enqueue a workflow start.
- The mock supplier is an independent loopback HTTP server. The production adapter uses SAP Cloud SDK with Destination or direct OAuth client credentials.
- Dashboard queries use a single currency, INR.
- The default SQLite database is in-memory. Set PERSIST_DB=1 after initializing the file database to preserve demo changes.
