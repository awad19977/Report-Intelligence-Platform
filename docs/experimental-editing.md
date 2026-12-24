# Experimental v2 text editing

The first v2 slice implements local no-op save-as and changes to existing main-report text objects. It is a development feature, disabled by default, and not a v2 release. Formula/parameter/formatting edits, embedded-subreport editing, source overwrite, remote editing and generation remain outside this slice.

The Community binary remains unchanged and read-only. Editing code lives only in the private commercial worker's conditional editor build. Public source contains the schemas, typed client methods, MCP orchestration, write policy and test fixtures; it contains no SAP mutation implementation. Community/Pro packaging and commercial release decisions remain separate.

## Build and enable locally

The private worker checkout and the installed Crystal 13 SDK/runtime are required:

```powershell
npm run build
.\scripts\build-experimental-editor.ps1
$env:CRYSTAL_WORKER_PATH = (Resolve-Path ..\Report-Intelligence-Commercial\workers\crystal-worker\bin\Editor\CrystalWorker.exe).Path
$env:RIP_ENABLE_REPORT_EDITING = 'true'
$env:RIP_ALLOWED_REPORT_ROOTS = 'C:\reports'
$env:RIP_ALLOWED_WRITE_ROOTS = 'C:\reports\edited'
$env:RIP_EDIT_JOURNAL_ROOT = 'C:\Users\your-user\AppData\Local\ReportIntelligence\EditOperations'
node apps/mcp-server/dist/index.js
```

The write root must already exist. Keep roots and journal storage restricted to trusted filesystem users. The worker starts automatically through the same MCP process lifecycle; do not start it separately. JSON configuration supports `enableReportEditing`, `allowedWriteRoots` and `editJournalRoot`, with the existing file/environment precedence.

Both explicit enablement and the ready capability `experimental_text_edit_v1` are required. The normal 16 tools stay available. A compatible local editor adds:

- `preview_report_edits`: target/value/hash/output-policy checks; no report is saved.
- `edit_report`: verified save-as and atomic publication to a new output path.
- `get_edit_operation`: reconcile a durable operation after a timeout, disconnect or worker restart.

An old/read-only worker never receives an optimistic edit request. The HTTPS `serve` entry point disables these tools and disables worker editing even if the environment requests it. The first slice is local only.

## Request a change

Read the source using `read_objects` to obtain the exact section/object identity, and use `check_integrity` to obtain its SHA-256. Use the same request for preview and apply:

```json
{
  "mode": "edit",
  "sourcePath": "C:\\reports\\invoice.rpt",
  "outputPath": "C:\\reports\\edited\\invoice.rpt",
  "expectedSourceSha256": "<64 hexadecimal characters>",
  "operationId": "<fresh UUID>",
  "edits": [{
    "kind": "set_text",
    "target": { "scope": "main", "sectionName": "ReportHeaderSection1", "objectName": "Text1" },
    "text": "Invoice summary"
  }]
}
```

No-op save/reopen uses `"mode": "save_as"` and `"edits": []`. Edit mode requires 1-20 unique targets; unknown properties and control characters are rejected. New text and the existing text are limited to 4096 UTF-16 characters. Only one-paragraph, one-text-element objects are supported. Embedded fields, compound rich-text runs, duplicate identities and subreport targets are rejected. Uniform existing font/style remains intact.

Preview establishes eligibility, not save compatibility. Apply rechecks the source hash and all targets under a source read lock. The worker copies the exact source bytes, uses supported SDK mutation APIs on the working copy, saves with the existing saved-data flag, closes/reopens, verifies, flushes the staged file, writes a durable verification record, then publishes with a no-overwrite move on the destination volume. It does not call `Refresh` or `VerifyDatabase`.

Source paths and output parents are checked against independent canonical read/write roots in both MCP and the private worker. Existing outputs are preserved, including outputs created by competing operations. Source aliases, output links/directories, alternate streams, device names and UNC/network destinations are rejected. Current scope requires local Windows drives. Writable configured roots must not be concurrently manipulated by untrusted filesystem users.

Write access does not imply read access: include the output directory under the read roots if the agent should inspect it using normal read tools.

## What verification establishes

Successful apply returns source hashes before/after, the output path/hash, requested text differences, allowed summary changes and a `verificationScope` describing its limits. It compares cloned SDK layout/data/database/print and embedded definitions, the SDK-serialized report options, the report summary, exact requested text and the saved-data flag.

Two save-time summary changes were observed and are allowed precisely: revision number increases by one, and LastSavedBy becomes the current worker account. Other summary differences fail verification.

The installed interop marks `ReportOptions.CubeBuilderType` as `FHidden`; local probes returned undefined values such as zero and varying non-enum integers. During comparison only, an undefined value of that one hidden field is replaced with an explicit sentinel. Valid enum values remain subject to exact comparison. This never modifies the report or loads comparison XML back into the SDK. The excluded/unverifiable field is disclosed in `verificationScope` and experimental MCP warnings; no universal report-equivalence claim is made.

Any other unsupported definition difference blocks publication. The existing private stress report currently fails a no-op data-definition comparison and is intentionally rejected. Verification is not rendered/visual validation, formula compilation or proof that individual saved rows are byte-equivalent. The original report bytes remain unchanged, and no existing output is replaced.

## Timeouts and operation identity

An operation ID is bound to the canonical source/output, expected source hash, mode and complete edit payload. Reusing it with a different request fails. Completed retries return the recorded result after checking the output hash; they do not reapply or rewrite the output. Recorded source hashes describe the original operation, not a fresh measurement on every status request.

Mutation timeouts, malformed success replies and worker exits become `EDIT_OUTCOME_UNKNOWN` with `retryable: false` in the typed client. Reconnect and call `get_edit_operation` with the original ID:

| State | Meaning and next step |
| --- | --- |
| `completed` | Output hash matches the recorded verified result |
| `verified_pending_publication` | Verified staging exists; explicitly resubmitting the identical request can finish publication after source/stage revalidation |
| `interrupted` | No verified completion record; inspect before starting a new operation |
| `failed` | The attempt failed; it will not be silently rerun under the same ID |
| `not_found` | No record in this configured journal; confirm the journal location before inferring the original outcome |

Status does not publish a staged file. The journal writes verification before publication so a crash after the move can be reconciled by output hash. Changed/missing completed output is a conflict. Interrupted staging is retained for reconciliation; completed/failed operations clean up only their known owned files. No recursive report-directory cleanup is performed.

Journal storage is bounded to 1000 records / 2000 files. Do not delete or move the journal while clients may retry operations. Deliberate archival ends that retained operation history. The tested durability boundary is process termination/restart; storage hardware power-loss guarantees are not claimed.

## Reproduce verification

```powershell
.\scripts\build-experimental-editor.ps1
# Separate test-only binary containing process-exit fault points:
.\scripts\build-experimental-editor.ps1 -EnableFaultTestHooks
npm run typecheck
npm run build
npm test
node scripts/verify-v2-editing.mjs
```

The real script uses temporary copies of existing local reports and checks no-op save/reopen, text read-back, source hashes, no-clobber, stale input, partial-batch rejection, both root-enforcement layers, changed-output detection, operation replay, cross-process status and crashes before/after publication. No sanitized public fixture or redistributable `.rpt` matrix is created. Set `RIP_V2_EVIDENCE_OUTPUT` to save the non-content verification summary.

Set `RIP_V2_DEMO_ROOT` to a **new** local directory to retain source/edited copies and their verification JSON for manual inspection. Those files contain the original saved data when present and must remain local/ignored. The script refuses to replace an existing demo directory. Normal SDK runtime binaries are never packaged with the public source.
