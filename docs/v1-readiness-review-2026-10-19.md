# Crystal MCP v1 readiness review

Historical starting snapshot. See the [2026-10-20 completion record](v1-completion-2026-10-20.md) for the subsequent implementation and current verification state.

Review date: 2026-10-19. Checkout reviewed: `a5cf3a7`. Scope: local source, bundled Community worker, installed dependencies, automated tests, and local Crystal-runtime checks. No implementation, dependency, binary, or package-version changes were made during this review.

## Decision

The current read-only MCP is a working baseline. The full scope in [CRYSTAL_MCP_V1_PLAN.md](../CRYSTAL_MCP_V1_PLAN.md) is **not complete**, and the project should not be described as fully production-ready based on these checks.

Proceed with v2 design now. Before exposing editing, close the extraction and verification gaps affecting each editable property. Before another release, resolve dependency findings and establish repeatable real-report regression coverage. Search, documentation generation, and remote deployment remain unfinished v1 roadmap items; completing all of them is not technically necessary to prototype local save-as editing. Moving those commitments to a later release would be an explicit scope change, not evidence that the original plan was finished.

The roadmap label "v1" is a product milestone. Current package versions remain `0.1.x`; this review does not declare or publish npm `1.0.0` or `2.0.0`.

## Verified in this review

| Check | Result | Limit |
| --- | --- | --- |
| `npm run typecheck` | Passed | Public TypeScript only |
| `npm run build` | All seven public workspaces built | Does not rebuild the proprietary C# worker |
| `npm test` | 39 passed; one opt-in real test skipped without configuration | Includes client lifecycle, mock MCP integration, discovery, and agent installation |
| Configured real-worker MCP suite | 20 MCP tests passed, including the real test | Combined with client and CLI suites, 40 distinct tests passed |
| Community package verifier | Passed | Confirms packaged content/checksums, not every SDK behavior |
| `rip doctor --report Orders10k.rpt --json` via the built CLI | Passed Node, Windows x64, npm worker discovery, protocol, and report-open checks | Technical runtime availability does not establish licensing status |
| Real `Orders10k.rpt` | All ten advertised tools passed; SHA-256 unchanged | Local-only fixture with saved data; redistribution approval remains absent |
| Real `HIS_ClaimOfCustomerSummary.rpt` | All ten tools passed; projections matched the full report; SHA-256 unchanged | Private local fixture; two explicit extraction warnings |
| `npm audit --omit=dev --json` | Failed: three affected packages, one critical and two high | Package findings require reachability assessment; no exploit was demonstrated |

For the second real report, extraction returned one data source, three formulas, eleven parameters, nine sections, fourteen main-report objects, one subreport, and two custom functions. Warnings remained `INCOMPLETE_FORMULA_SYNTAX` and `UNSUPPORTED_CUSTOM_FUNCTIONS`. Private report contents and extracted JSON remain outside tracked source.

The real checks exercise `read_report`, `read_metadata`, `read_data_sources`, `extract_sql`, `read_parameters`, `read_formulas`, `read_sections`, `read_objects`, `read_subreports`, and `read_running_totals`. These are ten MCP tools over the worker's canonical `read_report` operation, not ten independent SDK implementations.

## Remaining findings

### 1. Resolve dependency findings before another release

Installed dependency paths were confirmed with `npm ls`:

| Package | Installed | Severity | Patched version identified by advisory | Reachability in the reviewed workflow |
| --- | --- | --- | --- | --- |
| `@modelcontextprotocol/sdk` | `1.29.0` | High | `1.31.0` | Advisory concerns OAuth clients over HTTP; maintainer explicitly excludes MCP servers and stdio clients |
| `proxy-addr` through SDK -> Express | `2.0.7` | Critical | `2.0.8` | Requires HTTP trusted-proxy configuration; the active MCP entry point uses stdio |
| `@grpc/grpc-js` through `grpc-transport` | `1.14.4` | High | `1.14.5` | Experimental gRPC package is outside the active local stdio extraction path |

The gRPC package also has a low-severity error-disclosure advisory; npm counts the affected package once at its highest severity. Refresh the lockfile and minimum dependency ranges as appropriate, then rerun build, tests, audit, package checks, and local Crystal smoke tests. Do not use a forced major-version audit fix without reviewing the changes.

Primary maintainer advisories: [MCP OAuth credentials](https://github.com/modelcontextprotocol/typescript-sdk/security/advisories/GHSA-6qxp-vccf-f47h), [proxy address trust](https://github.com/jshttp/proxy-addr/security/advisories/GHSA-jqcg-44mw-7w3h), [gRPC certificate authorization](https://github.com/grpc/grpc-node/security/advisories/GHSA-m9gg-hp2v-232j), and [gRPC error disclosure](https://github.com/advisories/GHSA-f596-whhp-79r4). Findings and version recommendations are dated to this review.

### 2. Real regression fixtures do not cover the acceptance matrix

[Fixture notes](../tests/fixtures/crystal/README.md) retain the redistribution and host-licensing gaps. Only mock golden JSON is committed. The real integration test asserts the specific shape of `Orders10k.rpt`; it is not yet a generic runner for all sanitized reports.

Create approved fixtures and expected JSON/warnings for tables, formulas and parameters, groups/running totals, linked subreports, SQL commands or stored procedures, conditional formatting, and saved data. Maintain a configured Windows runtime job separately from public mock CI. A skipped real test must remain visible as missing runtime coverage.

### 3. Read-back coverage is insufficient for broad editing guarantees

[The public report schema](../packages/crystal-client/src/report.ts) and the inspected private worker extraction do not provide a complete report snapshot. Dedicated sort fields, record/group selection expressions, and full grouping/summary definitions are absent. Group-related fields exist on section DTOs but are not populated by the inspected section extractor. Object formatting currently includes horizontal alignment and keep-together, alongside object geometry, suppression, and can-grow; it is not a complete font/color/border or conditional-formatting model.

Formula syntax can be unavailable, and embedded-subreport custom functions have a known SDK extraction warning. Those limitations are acceptable only when surfaced honestly for reading; an edit targeting an unreadable property cannot claim verified success.

Add the data needed to verify each supported edit before enabling that edit. Treat a normalized comparison as evidence about represented properties, not proof of byte-for-byte or visual equivalence. Use independent SDK snapshots and visual comparison where required.

### 4. CLI commands still advertise placeholder behavior

[CLI implementation](../apps/cli/src/index.ts): `read`, `formulas`, `parameters`, `sql`, `search`, `document`, `validate`, and `export` print placeholder messages and currently finish successfully. `doctor`, `mcp`, and `agents install` work. The CLI README acknowledges this, but successful placeholder execution is misleading for scripts.

Wire supported commands through the shared MCP/client path, or make unsupported commands fail clearly with a nonzero exit status. Do not describe the CLI extraction surface as complete.

### 5. Intelligence and remote operation remain unfinished

Dependency metadata is extracted, but there is no exposed deterministic dependency-graph tool. Generated Markdown documentation, in-report search, collection search, incremental indexing, and representative question/answer acceptance tests remain unimplemented. Remote authenticated/encrypted worker operation, service mode, and cross-platform host acceptance are also pending. Existing gRPC scaffolding is not a verified remote Crystal product.

These remain explicit backlog items. Remote deployment should not be added to the first editing implementation.

### 6. Read-only lifecycle semantics must change for writes

[Client timeouts](../packages/crystal-client/src/client.ts) remove the pending request and reject with a retryable timeout; they do not cancel the worker operation. Reusing that behavior unchanged for edits could report failure while a save still completes. Write requests need operation identity, completion reconciliation, and no blind automatic retries.

The ready envelope contains capabilities, but the client does not retain them for tool availability checks. The current worker advertises only `read_report`, `health_check`, and `shutdown`. Editing must be negotiated and hidden when unavailable; adding a public tool alone will not make the shipped worker editable.

## Recommended sequence

1. Refresh vulnerable dependencies and prove the existing reader still works.
2. Establish cleared real fixtures and a no-op save/reopen comparison; improve the extraction snapshot needed for verification.
3. Implement one existing plain-text object change end to end through save-as, reopen, comparison, and source-hash verification.
4. Add formulas, parameter defaults/prompts, and selected formatting only when each can be verified reliably.
5. Complete remaining v1 intelligence/CLI commitments in a separately tracked stream. Add remote deployment after local editing is proven.

Detailed v2 design and acceptance criteria: [CRYSTAL_MCP_V2_PLAN.md](../CRYSTAL_MCP_V2_PLAN.md).
