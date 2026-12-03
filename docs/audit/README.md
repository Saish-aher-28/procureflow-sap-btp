# Dependency audit

Measured on Node.js 24.23.0 and npm 11.21.3 on December 3, 2026 against the npm registry. These are npm's counts of affected package entries, including packages affected through dependency chains. The production report is a subset of the full report.

| Audit scope                        |                    Before |      After |
| ---------------------------------- | ------------------------: | ---------: |
| Full workspace                     | 53 (39 moderate, 14 high) | 3 (3 high) |
| Production, `npm audit --omit=dev` |   11 (2 moderate, 9 high) | 1 (1 high) |

- Full JSON reports ([baseline](baseline-full.json), [final](final-full.json))
- Production JSON reports ([baseline](baseline-production.json), [final](final-production.json))
- Production text reports ([baseline](baseline-production.txt), [final](final-production.txt))

Run `npm audit --json` and `npm audit --omit=dev` to refresh these results. Audit exits nonzero when it finds advisories.

## Remediation

| Package                                    | Before                              | After                                   |
| ------------------------------------------ | ----------------------------------- | --------------------------------------- |
| SAP Approuter                              | 22.0.3                              | 23.5.0                                  |
| Approuter `ws`                             | 7.5.10 in the 22.0.3 manifest       | 8.23.1 via an Approuter-scoped override |
| CAP runtime / Development Kit              | 10.2.2 / 10.2.1                     | 10.2.2 / 10.2.1                         |
| SAPUI5 CLI / framework / Jest              | 4.1.0 / 1.136.11 / 30.5.2           | 4.1.0 / 1.136.11 / 30.5.2               |
| ESLint / `@eslint/js`                      | 9.39.5 / 9.x                        | 10.16.0 / 10.0.1                        |
| UI5 `pacote` / `sigstore`                  | 19.0.3 / 3.1.0                      | 22.0.2 / 5.0.1                          |
| Affected Jest and UI5 `glob` / `minimatch` | Multiple versions across both trees | 14.0.7 / 11.0.10 for affected ranges    |

Approuter 23.5.0 declares support for Node.js 24. It updates Axios, body-parser, compression and SAP logging, and removes the affected query-string, decode-uri-component and Moment paths. The Cloud SDK's resolved Axios and node-forge versions are 1.22.0 and 1.4.4. Approuter 23.5.0 still pins `ws` 8.21.3. The repository and standalone router package both apply the same 8.23.1 patch override. The startup script resolves Approuter through Node's module resolution, including when npm hoists it into the workspace root. The router's XSUAA route, destination token forwarding and CSRF settings remain configured in the deployment descriptor.

Jest 30.5.2 is the current stable registry release and works with the patched glob and minimatch paths. ESLint 10 aligns the root ESLint version with the ESLint 10 peer declared inside the CAP kit. UI5 CLI 4.1.0 is the current stable line. Its resolver uses `pacote` packument, manifest and extraction APIs. The scoped override updates these tooling paths, including the Sigstore chain. A cold-cache UI5 framework build failed with a scoped tar 8.1.0 override because pacote still calls the tar 7 streaming extraction API. The verified tar 7 dependency path remains. The UI5 2.14.20 audit suggestion was declined to preserve the current UI5 spec and SAP Fiori Elements stack.

No direct dependency carries a registry deprecation in the final lockfile. The remaining deprecations are transitive `axios-retry` under Approuter and `whatwg-encoding` in development tooling. Their replacements require changes in how the parent packages call them.

## Remaining development findings

CAP Development Kit 10.2.1 is the newest published release at the audit date. npm counts the affected kit and its bundled `tar` 7.5.22 and `ws` 8.22.1 as three high-severity entries. Bundle contents are part of the publisher's tarball and ordinary npm overrides cannot replace them. A patched kit release is required. See the full audit JSON for the complete set of advisory IDs, including [tar GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp) and [ws GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr).

## Remaining production finding

The workspace's production audit reports `tar` 7.5.24. The development UI5 resolver shares this installation with the optional `tar` peer of CAP 10.2.2. CAP's peer range is `^7.5.6`; the available fixes require tar 8, and the cold-cache UI5 build failed with the tested tar 8 override. The generated deployable modules each resolve their own production dependencies, and their package installations reported zero findings during the MTA build.
