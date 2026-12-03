# Supplier Cloud Integration iFlow

This specification requires a SAP Integration Suite tenant. Build an integration flow with an HTTPS sender endpoint beneath `/http/procureflow/suppliers`.

1. Extract the supplier code from the sender path, allow only `^[A-Z0-9-]{2,20}$`, and return 400 otherwise. Bind a technical caller authorized for the deployed iFlow.
2. Add a Request Reply step and an HTTP receiver. Externalize the master-data host, use an HTTP GET for the validated code, and store receiver authentication in Security Material. Keep the receiver host fixed even when caller paths vary.
3. Normalize the JSON response with a Groovy script step. Validate the supplier code and mandatory fields. Return 404 for a missing supplier, 502 for invalid payloads or upstream failure, and use `application/json`.
4. Add an exception subprocess that returns a sanitized payload. Use tenant monitoring and a correlation ID to trace the message processing log. Avoid logging OAuth material, vendor contact fields or entire HTTP headers.
5. Deploy the iFlow, validate the exact runtime invocation URL from Manage Integration Content, and configure the CAP Destination or direct OAuth settings. The CAP adapter appends the supplier code to the configured resource path.

Example receiver payload:

```json
{
  "id": "SUP-TECH",
  "displayName": "Pinebridge Technology Services",
  "email": "orders@pinebridge.example",
  "phone": "+91 80 5550 0100",
  "streetAddress": "16 Cedar Avenue, Bengaluru",
  "enabled": true
}
```

Example sender response:

```json
{
  "supplierCode": "SUP-TECH",
  "supplierName": "Pinebridge Technology Services",
  "contactEmail": "orders@pinebridge.example",
  "contactPhone": "+91 80 5550 0100",
  "address": "16 Cedar Avenue, Bengaluru",
  "active": true
}
```

For a read-only Business Accelerator Hub connectivity check, open an API's sandbox environment and copy its displayed GET URL. Supply a personal sandbox key through `HUB_SANDBOX_API_KEY` in the terminal environment. Run `curl --fail --silent --show-error -H "APIKey: ${HUB_SANDBOX_API_KEY:?}" "$HUB_SANDBOX_GET_URL"` in a private terminal. Use the API's documented header if it differs. This probe is optional and does not write supplier data.

- [SAP Cloud SDK HTTP client](https://sap.github.io/cloud-sdk/docs/js/features/connectivity/http-client)
- [SAP Business Accelerator Hub](https://api.sap.com/)
