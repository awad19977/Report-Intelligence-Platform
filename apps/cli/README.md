# @report-intelligence/cli

Command-line access to Crystal inspection, dependency analysis, documentation and indexed search. These features describe the development checkout; publish updated packages before relying on them from the existing npm release.

## Install

```sh
npm install --global @report-intelligence/cli
rip --help
```

`read`, `formulas`, `parameters`, `sql`, `dependencies`, `document`, `search`, `validate`, `integrity`, `doctor`, `mcp`, `serve` and `agents install` use the shared runtime/MCP implementation. Runtime export is outside v1 and returns an explicit nonzero unsupported error.

See the [analysis and CLI guide](../../docs/intelligence-tools.md) and [HTTPS remote/service guide](../../docs/remote-workers.md). CLI `--config`, `--worker` and `--reports` overrides take precedence over environment/file defaults. Remote clients use Windows-host report paths unchanged.

```sh
rip doctor --report C:\reports\example.rpt
rip mcp
rip agents install codex --reports C:\reports
```

`doctor` is also available as `rip doctor --json` for scripts. Without `--report`, it checks worker discovery and the protocol; opening a report is required to verify the SAP Crystal runtime. `rip mcp` starts the same stdio server as `@report-intelligence/mcp-server`.

`rip agents install` supports `codex`, `claude`, `cursor`, and `vscode`. Codex uses its MCP registration command. The other agents receive project configuration in `.mcp.json`, `.cursor/mcp.json`, or `.vscode/mcp.json` respectively. Existing unrelated servers are preserved. Run the command from the project where the coding agent will work; `--reports` sets the only directory the MCP server can read. The generated configuration starts the pinned npm MCP server and its optional Windows worker automatically.

## License

LGPL-3.0-only.
