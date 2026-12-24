# Crystal MCP v2: verified report editing

Status: In progress, 2026-10-20. The user authorized implementation. The first experimental local slice implements save-as, existing one-run text edits, SDK read-back checks, explicit write policy and operation recovery. See [setup, limits and verification](docs/experimental-editing.md). Formula/parameter/formatting work and release packaging remain pending.

The v1 baseline is documented in the [completion record](docs/v1-completion-2026-10-20.md). The [v1 delivery plan](CRYSTAL_MCP_V1_PLAN.md) remains the record of original commitments. This proposal defines a local editing milestone and does not silently declare those commitments complete.

## Product outcome

An MCP client can request a supported change to an existing Crystal Report, preview the intended difference, and receive a new `.rpt` only after it has been reopened and verified. The input report remains unchanged. Existing read tools continue to work with read-only workers.

First acceptance example: change an existing plain-text heading, save it as a new report, reopen it, confirm the heading and unaffected supported structure, and confirm the source SHA-256 is unchanged. This is the first implementation slice, not a promise of a complete visual designer.

## Scope and order

| Stage | Supported operations | Required proof |
| --- | --- | --- |
| 0: Verification foundation | No-op save-as on cleared fixtures | SDK save/reopen feasibility, source preservation, documented save normalization, independent snapshots |
| 1: Text | Replace an existing plain-text object's text by exact identity | Exact read-back, no structural drift, reject rich text/embedded fields unless explicitly supported |
| 2: Formula | Replace an existing formula body without renaming it | Available original syntax, SDK validation where available, reopen/read-back and dependent-report checks |
| 3: Parameter | Change a supported static parameter's prompt or typed default values | Type/cardinality/range validation; exact persistence; preserve links and database bindings |
| 4: Formatting | Explicit allowlist of geometry, suppression, alignment, and later fonts/colors | Read-back for every property; unit conversion; controlled render comparison when layout changes |
| 5: Wider scope | Embedded-subreport versions of proven edits | Unambiguous subreport/object identity; unchanged main-to-subreport links; reopen verification |

Initial parameter scope excludes renaming, type changes, cascading/dynamic lists, database-bound and linked parameters. Initial text scope excludes structural object replacement and markup conversion. Formula validation that the installed SDK cannot perform must not be represented as successful compilation; restrict support or report the missing capability.

All SAP mutation APIs and runtime-specific persistence behavior require a feasibility test on the installed SDK. This plan does not assume that a readable property is writable or survives save/reopen.

## Source ownership and distribution

Keep the established source boundary:

- Public repository: typed edit schemas, protocol definitions, client methods, MCP orchestration, path policy, generic diff presentation, mock tests, and documentation.
- Separate `Report-Intelligence-Commercial` source: SAP SDK mutation mappings, internal verification snapshots, runtime validation, and save/reopen implementation.
- Binary distribution: stage only the chosen reviewed worker edition; preserve checksums and exclude SAP assemblies.

The existing product boundary reserves advanced editing for the commercial implementation. Whether a particular edit is offered in Community or Pro is a product decision before distribution. Capability negotiation must enforce the actual worker feature set regardless of edition labels. No new payment or activation system is required for the first technical slice.

Keep one-command installation/discovery. Do not require users to start a second worker manually. If Pro requires a separately distributed binary, reuse the existing edition discovery and explicit-path override.

## Public interface proposal

Start with two tools backed by shared strict schemas:

- `preview_report_edits`: read-only with respect to report files; validates targets, values, source hash, capability coverage, and destination policy, then returns a normalized intended diff and verification limitations.
- `edit_report`: applies a bounded batch to a private working copy, saves, reopens, verifies, and publishes a new output. MCP annotations must identify it as a write operation; do not mark it read-only or automatically retryable.

Proposed common input:

```json
{
  "sourcePath": "C:\\reports\\invoice.rpt",
  "outputPath": "C:\\reports\\edited\\invoice.rpt",
  "expectedSourceSha256": "<64 hex characters from inspection>",
  "operationId": "<unique client operation identifier>",
  "edits": [
    {
      "kind": "set_text",
      "target": { "scope": "main", "sectionName": "ReportHeaderSection1", "objectName": "Text1" },
      "text": "Invoice summary"
    }
  ]
}
```

Use a discriminated union for edit kinds, bounded batch/text sizes, and strict rejection of unknown fields. Require the expected source hash for mutation. Preview is useful to the user but must never become a substitute for revalidation at apply time. Initial output parents must already exist; no recursive directory creation is needed.

Successful apply returns operation ID, source hash before/after, output path/hash, applied targets, normalized verified diff, warnings, and verification scope. Unsupported or unreadable target properties fail before publication. Do not include credentials, current sensitive parameter values, saved rows, or complete internal snapshots in diffs or logs.

New error contracts should distinguish source conflict, missing/ambiguous target, unsupported edit, destination exists, access denied, save failure, verification failure, and unknown operation outcome. Final names and JSON schemas belong in the contract milestone.

## Compatibility and capability negotiation

The existing worker protocol is `1.0` with an exact version check. Product version 2.0 does not require worker protocol 2.0 automatically.

Prefer additive editing commands/capabilities under protocol `1.0` while keeping existing read envelopes unchanged. Before introducing new error codes or response shapes, test the client/worker compatibility matrix explicitly; old clients currently reject unrecognized error codes. If compatibility cannot be preserved, define a deliberate protocol upgrade and dual-version support rather than just changing the constant.

Persist the ready capabilities in the client. Advertise editing tools only when both the worker supports the proven operations and explicit write configuration is enabled. Suggested configuration: `RIP_ENABLE_REPORT_EDITING=true` and a separate canonical `RIP_ALLOWED_WRITE_ROOTS`. Read roots must not implicitly grant write access.

Test old-client/new-worker reads, new-client/old-worker reads, and new-client/old-worker attempts to edit. Unsupported edits must never be sent optimistically to an old worker. Negotiate any new operation-status or cancellation command as well.

## Save, verify, and publish transaction

1. Validate strict input, configured read/write roots, worker capabilities, file size, batch limits, and destination extension.
2. Resolve the existing source and destination parent. Reject paths outside policy, directory destinations, alternate data streams, source aliases, and symlink/junction escapes. Account for Windows case folding, hard links, and destination races.
3. Obtain an operation lock and stable source snapshot. Hash the bytes actually copied to the working area; compare with `expectedSourceSha256`. Recheck source identity/hash before publication and report concurrent change rather than claiming preservation.
4. Inspect the complete batch against the same snapshot. Reject missing/ambiguous identities, unsupported objects, invalid values, and verification gaps before applying mutations.
5. Apply changes using supported SDK APIs to a private working copy. Do not call refresh, run a database query, or implicitly change connections or saved-data policy.
6. Save a worker-owned temporary `.rpt` on the destination volume. Close all SDK handles, then reopen that saved file and independently extract the verification snapshot.
7. Verify each requested change and the unaffected supported invariants. Reject unexpected differences. Allow only narrowly documented save normalization established by the no-op fixture matrix; never ignore broad model regions just to pass a diff.
8. Publish with an operation that fails if the destination exists, including a concurrent creation. Never implement default publication as an overwriting rename/copy. Final output becomes visible only after verification; cleanup may delete only files owned by this operation.
9. Persist a bounded operation result and return the verified output identity. On failure preserve source and pre-existing destination files, discard or quarantine owned temporary output, and report the operation's known state.

Initial scope rejects source overwrite and existing-destination overwrite. A future explicit replacement workflow would need backup/recovery semantics and separate acceptance tests. Do not add it to the first release slice.

For service or shared-host use, filesystem permissions must also protect configured roots from untrusted concurrent path manipulation. An allowed-root string check alone cannot guarantee that policy under arbitrary concurrent filesystem changes.

## Verification model

The existing extraction JSON does not include all persisted Crystal settings. Extend read-back for the first editable property and add private SDK snapshots of unaffected structures needed to detect damage: field bindings, data-source identities, formulas, parameter definitions, section/object identities and counts, subreport links, groups, sorts, selection expressions, and relevant formatting.

Keep untouched opaque features intact through the SDK. A snapshot cannot prove equality of data it cannot observe. Define fixture categories and unsupported cases explicitly; block the relevant edit when an unknown property prevents meaningful verification. Do not advertise universal "no unintended changes" based only on today's normalized JSON.

Maintain separate evidence for:

- Source byte preservation: matching SHA-256 before/after plus concurrent-change detection.
- Output persistence: actual saved bytes reopen and contain the requested values.
- Structural preservation: supported unrelated values match, subject only to documented normalization.
- Visual behavior: controlled preview/render or manual Crystal Designer inspection for relevant layout/formula scenarios.

Record whether saved data existed and verify the selected preservation policy. Returning no saved rows through MCP does not prove the output contains no saved data. Editing must not silently strip or refresh it.

## Timeout and recovery semantics

Read timeouts terminate the failed worker and may be retried explicitly. Edit timeouts, malformed success replies and worker exits now produce non-retryable `EDIT_OUTCOME_UNKNOWN`; clients must reconcile by operation ID.

Use a caller-supplied operation ID bound to source hash, output path, and canonical edit payload. The same ID and payload may reconcile the existing result; the same ID with a different payload must fail. Maintain enough durable state to distinguish not started, in progress, failed, and verified/published after process restart. A completed output hash should participate in reconciliation.

A timeout or disconnected client is an unknown outcome until reconciled. Never automatically issue the mutation again. Capability-gated status lookup, operation-owned staging, exclusive destination publication, and crash recovery must be tested before unattended batch editing. Cancellation is only definitive before publication when the worker confirms it.

## Implementation milestones

### A. Close the reader evidence gaps

- Resolve the dated dependency audit findings.
- Add cleared fixtures and expected extraction artifacts; retain local private reports only as supplementary tests.
- Correct misleading CLI placeholders or return explicit unsupported errors.
- Implement the verification snapshot and run no-op save/reopen on the intended runtime matrix.

Exit: existing reads still pass; no-op save behavior and limitations are documented; the first editable property is observable and testable. Remaining v1 search/remote commitments stay tracked separately.

### B. Establish editing contracts

- Add edit input/result/error schemas and client capability retention.
- Add separate write-root configuration, output authorization, and operation identity.
- Add mock-worker protocol cases for preview, apply, unsupported capability, conflict, and ambiguous outcomes.
- Decide compatibility and edition distribution based on tested behavior.

Exit: read-only workers remain usable; invalid or disabled edits fail before SDK mutation; no unproven tool is advertised in a normal installation.

### C. Prove one real text edit

- Implement private-worker plain-text mutation and verified save-as.
- Wire preview and apply through MCP.
- Prove source preservation, exact read-back, invariant comparison, and no-clobber publication on a cleared fixture.
- Prove failure cleanup and result reconciliation after timeout/crash.

Exit: an external MCP client performs the first acceptance example without manually running the worker. Keep the feature experimental until the relevant failure matrix passes.

### D. Expand one verified operation at a time

- Formula replacement with validation and dependency-aware evidence.
- Typed static parameter defaults/prompts.
- Narrow formatting with explicit units and render checks.
- Embedded-subreport targets after main-report changes are proven.

Exit: every advertised edit kind has successful real save/reopen tests and unsupported-case tests. Partial-batch failure publishes no output.

### E. Package and release

- Build/stage the chosen private worker edition and regenerate binary checksums.
- Verify committed/archive bytes, package contents, licenses, and exclusion of SAP assemblies and private source.
- Test a fresh consumer install using automatic worker discovery and explicit edit opt-in.
- Run old/new compatibility checks and the licensed Windows edit matrix.
- Select package versions/dist-tags and release notes at release time; planning does not publish packages.

Exit: documented supported runtime/operation matrix, reproducible test evidence, clear limitations, and an installable verified editor.

## Required failure matrix

| Area | Cases |
| --- | --- |
| Validation | Empty/oversized batches, unknown fields, duplicate/conflicting edits, wrong value type, unknown/read-only property |
| Identity | Missing/duplicate target, stale source hash, source changes during copy or apply, same-file aliases |
| Filesystem | Outside read/write roots, symlink/junction escape, existing output, concurrent output creation, permission denial, disk full, locked files |
| SDK | Invalid formula, unsupported text object, save failure, corrupt output, reopen failure, unintended structural change |
| Lifecycle | Timeout before/after save/publication, worker exit, host restart, repeated operation ID, conflicting operation ID payload, cleanup failure |
| Preservation | Source hash, existing destination hash, saved-data policy, subreport links, object/field bindings, unrelated formulas and parameters |
| Distribution | Old/new client-worker combinations, read-only edition, editing disabled, fresh installation, runtime unavailable |

Mock tests prove orchestration and rejection paths. They cannot establish `.rpt` correctness. Real tests require the supported Windows Crystal runtime; visual/render tests may need controlled data and separate approval for any external database access.

## Deferred scope

SQL command editing, connection replacement, schema migration, formula/object renaming, structural object/section insertion or deletion, arbitrary script execution, blank-report generation, visual designer, remote editing, and multi-engine conversion are outside this initial plan. Template-based generation can follow once safe editing is proven.

## Current slice and next task

The first local text/save-as path is implemented through the private experimental worker, typed client, MCP preview/apply and operation status. The unchanged Community worker stays read-only. No sanitized public fixtures were created, per the user exclusion. Real private-copy tests cover save/reopen, exact text read-back, source preservation, no-clobber, scope enforcement, partial-batch rejection and process-crash reconciliation.

Verification has a narrow explicit exception for undefined values of the SDK-hidden CubeBuilderType option; no other option fields are dropped. A local stress report with unsupported data-definition changes is rejected rather than published. These constraints and the absence of visual/saved-row equivalence proof keep the feature experimental.

Next: broaden the supported-runtime/visual matrix, then implement existing formula replacement with its own validation/read-back gate. Edition packaging and release versions remain separate decisions; nothing has been published.
