# V1 implementation completion record

Completed implementation pass: 2026-10-20, Africa/Khartoum. This supersedes the current-status conclusions in the [initial readiness review](v1-readiness-review-2026-10-19.md); that document remains a historical record of the starting findings.

## Delivered

| V1 area | Implementation and verification |
| --- | --- |
| Existing reader | Ten read tools preserved; real source/working-copy hashes unchanged |
| Extraction gaps | Main and embedded groups, sorts, summaries and selection formulas; typed parameter defaults; static font/color/border extraction; explicit warning for unsupported conditional-formatting details |
| Dependency analysis | Stable scoped node/edge identities, formula/field/parameter/running-total/table/join/subreport relationships and unresolved references |
| Documentation | Markdown generated from the same extracted model, including purpose metadata, SQL, inventory, lineage and warnings |
| Search | Literal scoped search, root authorization, bounded traversal/results, persistent redacted content-hash index, worker invalidation and deleted-file pruning |
| Acceptance questions | Deterministic tests for formula dependencies, table usage, parameter inventory, report purpose, subreport scope and missing-reference/cycle behavior |
| CLI | Real extraction, analysis, Markdown documentation, indexed search, structure validation and integrity commands; operational/unsupported failures return nonzero status |
| Local setup | Automatic Community/Pro discovery preserved; real `doctor` checks; configurable file/environment/CLI priority |
| Remote operation | Standard MCP Streamable HTTP over TLS, bearer-token files, Host/Origin controls, request bounds, root authorization on the Windows host, portable stdio proxy and remote doctor |
| Optional service | Packaged public .NET Framework SCM launcher and installer; console-mode startup, authenticated real-report read and graceful shutdown verified |
| Dependency remediation | MCP SDK, gRPC, proxy-addr and source-map-js updated; full workspace and fresh production-consumer audits pass with zero findings |
| Distribution | Updated binary-only Community worker and checksums; eight local npm tarballs checked; fresh consumer automatically discovers its own npm worker and runs real reads/docs/indexed search |

The existing open/private boundary is preserved. SAP adapter changes remain in `Report-Intelligence-Commercial/workers/crystal-worker/Program.cs`; public source contains contracts and orchestration. The staged Community binary contains the new extraction behavior. SAP assemblies, private adapter source and private reports were excluded from the checked tarballs.

## Explicit exclusion and limits

The user excluded **sanitized real-report regression fixtures** from this task. No sanitized `.rpt` binary or real-report golden matrix was created or committed. Existing private local reports were used through temporary copies; extracted business data and package-consumer evidence remain in ignored local output.

Known SDK limitations remain visible warnings, rather than invented extraction. Structural validation is not formula compilation, database execution, rendering or proof of visual equivalence. Stored-procedure bodies are not embedded command SQL. Runtime PDF/Excel export is not part of the Milestone 0-4 implementation; the CLI export placeholder now fails explicitly. Editing, generation, multi-engine work and cloud features remain future milestones.

## Evidence

The following were run against this implementation:

- Public TypeScript typecheck and all-workspace build.
- **51 tests passed** in the configured full suite: 24 client/intelligence, 24 MCP/configuration/index/HTTPS/real-runtime, and 3 CLI tests. Typecheck and the all-workspace build also passed.
- `node scripts/verify-v1.mjs Orders10k.rpt` and the equivalent run for `HIS_ClaimOfCustomerSummary.rpt`: all **16 tools**, source and temporary-copy SHA-256 preservation, and incremental-cache reuse passed for both reports.
- Configured real-worker integration tests, including HTTPS proxy-to-real-Crystal access, passed.
- `node scripts/verify-service-smoke.mjs`: compiled launcher, console startup, authenticated real-runtime read, and graceful shutdown passed.
- `RIP_VERIFY_LINUX=1` service smoke: a native Python MCP client in Kali Linux/WSL authenticated over certificate-verified TLS and read metadata from the Windows worker. This verifies a native Linux client against the real Windows endpoint; it is not a Linux execution of the Node proxy.
- `node scripts/verify-v1-package.mjs`: packed all seven public workspaces plus the worker, checked exclusions, installed into an independent consumer, passed real automatic-worker discovery/extraction/documentation/index reuse, and passed its production dependency audit.
- Community binary checksum verification and repository whitespace/link checks.

Reproducible commands from a built checkout:

```powershell
npm run typecheck
npm run build
npm test
npm audit --audit-level=high
node distributions/crystal-worker-community-win32-x64/verify-package.cjs
$env:CRYSTAL_WORKER_PATH = (Resolve-Path distributions\crystal-worker-community-win32-x64\bin\CrystalWorker.exe).Path
$env:CRYSTAL_TEST_REPORT = (Resolve-Path Orders10k.rpt).Path
npm test
node scripts/verify-v1.mjs
node scripts/verify-service-smoke.mjs
node scripts/verify-v1-package.mjs
```

Use only locally authorized reports. The optional Linux smoke requires the existing `kali-linux` WSL distribution and Python; it starts that distribution and binds an authenticated temporary test server to all interfaces. The ordinary smoke binds loopback only. Its TLS key/token are intentionally public test values and are never suitable for deployment.

## Environment checks and release state

- Native macOS execution was not available locally. CI now defines Ubuntu, Windows and macOS jobs for Node 20/22/24, including the same portable HTTPS proxy tests. Those new CI jobs have not run from this unpushed checkout.
- The Windows SCM service was not installed or started as a system service on this machine. Compilation and the actual launcher/Node/worker startup/shutdown path were verified in console mode. Target service-account permissions and SCM deployment remain operational checks.
- A working SAP runtime was measured; licensing/deployment-owner signoff was not independently established.
- No packages were published, no versions were bumped, and no branch was pushed. Publishing requires new release versions and refreshed internal dependency pins before consumers can obtain these changes from npm.

These are explicit environment/publication limits, not passing deployment evidence. The v1 source implementation is ready for the next development milestone under the requested fixture exclusion; this record does not declare an untested deployment production-ready.
