# Crystal MCP v1 Tracker

## Legend

- `[x]` Done
- `[~]` In progress
- `[ ]` Planned
- `[!]` Blocked or requires an external environment

## Completion: 2026-10-20

V1 source implementation is complete under the user's explicit exclusion of sanitized real-report regression fixtures. See the [completion record](docs/v1-completion-2026-10-20.md), [analysis guide](docs/intelligence-tools.md), and [remote/service runbook](docs/remote-workers.md). Packages remain unpublished development changes. Native macOS execution and actual SCM/account deployment are unverified operational checks.

Final configured verification: typecheck and all-workspace build passed; **51 tests passed**, including real Crystal and HTTPS tests. Both local reports passed all 16 tools with unchanged source hashes. Native Linux HTTPS access, service console lifecycle, eight packed-package/fresh-consumer checks and zero-vulnerability audits passed.

## Readiness review: 2026-10-19

- [x] Review current source, build, typechecking, and all public automated suites.
- [x] Rerun all ten MCP read tools on two local reports and verify unchanged source hashes.
- [x] Verify bundled-worker checksums and automatic npm worker discovery through `doctor`.
- [x] Record the [v1 readiness review](docs/v1-readiness-review-2026-10-19.md): working reader baseline; full v1 scope remains incomplete.
- [x] Resolve dependency findings; full workspace and fresh production-consumer audits report zero vulnerabilities.
- [ ] Sanitized real-report regression fixtures and cleared golden matrix: EXCLUDED by user request. Generic private-report verification is available through `scripts/verify-v1.mjs`.
- [x] Add groups, sorts, selection, summaries, parameter defaults and static formatting; explicitly warn about unsupported conditional-formatting details.
- [x] Wire extraction, analysis, documentation, search, validation and integrity CLI commands; runtime export returns explicit unsupported status.

## Version 2: experimental text-editing slice

Verification on 2026-10-20: full typecheck/build passed, 59 configured tests passed, and the real SDK save/reopen/text/crash-reconciliation checks passed. Default worker compilation stays read-only; an older v1 client can still read the new private worker. The Community binary checksum remains unchanged. See [the current scope and setup](docs/experimental-editing.md).

- [x] Write the [v2 editing plan](CRYSTAL_MCP_V2_PLAN.md), including public/private ownership and staged operation scope.
- [x] Prove no-op save-as/reopen and SDK definition checks on temporary private report copies. Sanitized fixtures remain excluded; verification limits are explicit.
- [x] Define strict text/save-as contracts, capability negotiation, separate host/worker write-root checks, source locks/hashes, and durable operation reconciliation.
- [x] Implement existing main-report one-run text edits with verified save-as and no-clobber output publication.
- [ ] Add verified formula replacement, typed parameter defaults/prompts, and narrow formatting incrementally.
- [x] Verify capability/enablement gates, old-worker rejection, mutation timeout/disconnect semantics, existing-output/stale-input/batch rejection, cross-process status and crashes before/after publication.
- [ ] Complete the wider SDK/runtime/visual matrix and edition packaging before promoting the experiment to a released editor.

## Milestone 0: Planning alignment

- [x] Establish Crystal MCP v1 as the active objective.
- [x] Add the authoritative v1 delivery plan.
- [x] Replace the infrastructure-first implementation plan.
- [x] Replace the phase roadmap.
- [x] Document v1 non-goals.
- [x] Document the intended open-source/commercial boundary.

## Public release preparation

- [x] Physically separate public and commercial implementation code.
- [x] Verify package-level LGPL notices and public npm tarball contents.

## Milestone 1: `read_report` vertical slice

### Contract

- [x] Add a worker protocol version.
- [x] Define ready, request, success, warning, error, and shutdown envelopes.
- [x] Define stable error codes.
- [x] Finalize the Crystal-shaped `Report` response schema.
- [x] Define redaction rules for connections, credentials, and errors.

### Worker client

- [x] Remove the hardcoded Debug worker path.
- [x] Read worker path and timeouts from configuration.
- [x] Start the worker and verify its ready/version message.
- [x] Correlate requests and responses.
- [x] Reject pending calls on timeout, malformed output, or worker exit.
- [x] Add graceful shutdown and forced cleanup.
- [x] Ensure diagnostic logs never contaminate stdout protocol frames.

### MCP integration

- [x] Initialize the worker client when the MCP server starts.
- [x] Validate `read_report` arguments.
- [x] Canonicalize paths and enforce allowed roots.
- [x] Call the worker's `read_report` command.
- [x] Validate the response schema.
- [x] Redact secrets.
- [x] Return structured MCP errors.
- [x] Dispose of the worker on shutdown.

### Verification

- [x] Add a mock worker executable or fixture process.
- [x] Add an MCP-to-mock-worker integration test.
- [x] Add an opt-in real-worker integration test with before/after SHA-256 verification.
- [x] Keep `Orders10k.rpt` local-only; all 16 tools now pass with unchanged hashes. Sanitized replacement is excluded from this task.
- [x] Rebuild the private worker against installed Crystal 13 assemblies with zero errors/warnings; verify its real extraction and lifecycle.
- [!] Deployment-owner licensing confirmation remains external to technical runtime checks.
- [x] Run all 10 advertised MCP read tools end to end against local-only `Orders10k.rpt`.
- [x] Verify the real fixture's SHA-256 before and after the MCP read, including failure paths.
- [x] Run all 10 tools and projection-consistency checks against local-only `HIS_ClaimOfCustomerSummary.rpt`; preserve its redacted JSON under ignored `test-results/`.

## Milestone 2: Read-only extraction

- [x] `read_metadata`
- [x] `read_data_sources`
- [x] `extract_sql`
- [x] `read_parameters`
- [x] `read_formulas`
- [x] `read_sections`
- [x] `read_objects`
- [x] `read_subreports`
- [x] `read_running_totals`
- [x] Explicit unsupported-feature warnings
- [x] Extract main-to-subreport link fields, including Crystal's linked parameter name.
- [x] Populate formula field/formula references and typed dependency identifiers.
- [x] Extract database table links and main-report custom functions.
- [x] Emit path-specific warnings where the installed SDK cannot expose embedded-subreport custom functions.
- [x] Golden JSON test covers the complete mock report and expected warnings. Sanitized real-report matrix fixtures are explicitly excluded.

## Milestone 3: Intelligence layer

- [x] Deterministic dependency graph
- [x] Markdown documentation
- [x] Search within one report
- [x] Search configured report roots
- [x] Incremental file index
- [x] Representative AI question/answer acceptance tests

## Milestone 4: Setup and remote operation

- [x] `rip doctor`
- [x] Runtime and worker discovery (explicit path, Pro, Community npm package, conventional install paths)
- [x] Local Community worker npm installation documentation
- [x] Optional Windows service mode
- [x] Remote encrypted transport
- [x] Remote authentication and authorization
- [~] Cross-platform verification: Windows proxy and native Linux-to-Windows real MCP read passed; Ubuntu/Windows/macOS Node CI coverage configured. Native macOS execution is not available locally.

## Future milestones

- [ ] Safe save-as editing
- [ ] Read-after-write verification
- [ ] Template-based generation
- [ ] Second report-engine plugin
- [ ] Evidence-driven Report IR
- [ ] Cloud and enterprise platform

## Current next task

The first v2 text-editing slice is implemented; see [experimental setup and verification](docs/experimental-editing.md). Next, expand the fixture/runtime and visual checks, then implement formula replacement. V1 code, local real-report acceptance, HTTPS authentication, native Linux protocol access, optional service console lifecycle and fresh package-consumer checks are complete. Sanitized fixtures remain excluded; native macOS CI and actual service-account/SCM deployment checks remain explicitly unverified. Nothing has been published or pushed.
