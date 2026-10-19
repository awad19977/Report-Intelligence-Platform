# V1 analysis, documentation and search

Six tools extend the ten read tools:

| Tool | Input | Result |
| --- | --- | --- |
| `analyze_dependencies` | `filePath` | Deterministically sorted scoped nodes and edges; unresolved references are explicit |
| `generate_documentation` | `filePath` | `{format: "markdown", content: "..."}` covering metadata, data sources, SQL, parameters, formulas, layout, groups/sorts/selection, totals, lineage and warnings |
| `search_in_report` | `filePath`, `query`, optional `kind`, `caseSensitive`, `limit` | Scoped evidence paths, bounded text snippets, total matching fields and truncation flag |
| `search_reports` | `query`, optional `roots`, `kind`, `caseSensitive`, `limit`, `maxReports` | Matches with file identity, index/cache counts, per-file failures and truncation flag |
| `validate_report` | `filePath` | Extracted-structure issues, duplicate identities, unresolved references and formula-cycle detection |
| `check_integrity` | `filePath` | SHA-256 before/after a read, preservation result and structural validation |

All report access uses the same canonical-path, allowed-root, size, schema and redaction boundary as the existing read tools. Collection roots must be directories under configured roots. Directory symlinks are not followed; every discovered report is independently authorized before extraction. Search is literal; regular expressions and arbitrary filesystem queries are unsupported.

`kind` may be `all`, `metadata`, `table`, `field`, `formula`, `parameter`, `sql`, `object`, `text`, `runningTotal` or `customFunction`. Search defaults to 100 matching fields and 100 reports; explicit limits are bounded to 1000. Traversal is bounded to 50,000 entries. Matching fields are counted once per extracted entry, not once per substring occurrence. Returned snippets are bounded to 768 characters around the first match.

Dependency edges point from a consumer to its dependency. Main-report and embedded-subreport identities are separate; missing definitions remain unresolved nodes. This is a graph of extracted metadata, not a complete Crystal formula parser or proof of runtime semantics. Stored-procedure names identify database-resident procedures; their SQL bodies are not claimed to be embedded commands.

Validation does not compile formulas, connect to a database, render a report or prove visual correctness. `valid: false` can reflect extraction gaps rather than a corrupt `.rpt`. Extraction warnings remain a separate MCP content item and are also included in generated Markdown. The original source remains unchanged.

The index reuses extracted, redacted snapshots when source bytes and worker identity are unchanged. Replaced or modified files are re-extracted; deleted reports are absent from scan results. Corrupt or obsolete cache files are rebuilt. At most 100 snapshots and approximately 30 MiB are retained. The default disk location is the current user's `.cache/report-intelligence` directory; see [remote/configuration instructions](remote-workers.md) for overrides or disabling persistence.

CLI examples from a built checkout:

```powershell
node apps/cli/dist/index.js read C:\reports\invoice.rpt
node apps/cli/dist/index.js formulas C:\reports\invoice.rpt
node apps/cli/dist/index.js parameters C:\reports\invoice.rpt
node apps/cli/dist/index.js sql C:\reports\invoice.rpt
node apps/cli/dist/index.js dependencies C:\reports\invoice.rpt
node apps/cli/dist/index.js document C:\reports\invoice.rpt --output C:\reports\invoice.md
node apps/cli/dist/index.js search Invoice --paths C:\reports --type formula
node apps/cli/dist/index.js validate C:\reports\invoice.rpt
node apps/cli/dist/index.js integrity C:\reports\invoice.rpt
```

Machine-readable results go to stdout; warnings/errors go to stderr. Structural validation issues exit with status 2; operational/unsupported failures exit with status 1. Markdown output refuses to overwrite an existing output file. Runtime PDF/Excel export remains outside v1; `export` now returns an explicit unsupported error instead of a successful placeholder.
