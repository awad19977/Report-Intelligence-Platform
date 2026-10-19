# Remote Windows worker and optional service

These instructions describe the development implementation. Publish updated packages before treating the new commands as available from the existing npm release.

The Windows host runs the same read-only MCP tools over authenticated HTTPS. Linux/macOS clients use the stdio proxy, so report paths remain Windows-host paths and the agent-facing tool schemas stay identical. Report files stay on the Windows host; no upload or database-credential endpoint is provided. Experimental gRPC scaffolding is not used by this transport.

## Windows host

Install Node.js 20+, the compatible SAP Crystal runtime, and the platform/worker packages. For a source checkout, run `npm ci` and `npm run build`. Verify local runtime access first:

```powershell
node apps/cli/dist/index.js doctor --report C:\reports\example.rpt --json
```

Create a random bearer token in a restricted file, and provision a TLS certificate/key for the host's DNS name using your normal certificate process. For example, after creating the configuration directory:

```powershell
$taskToken = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
Set-Content -LiteralPath C:\ProgramData\ReportIntelligence\remote-token.txt -Value $taskToken -NoNewline
Remove-Variable taskToken
```

Store this JSON as `C:\ProgramData\ReportIntelligence\rip.config.json`:

```json
{
  "allowedReportRoots": ["C:\\reports"],
  "indexPath": "C:\\ProgramData\\ReportIntelligence\\index.json",
  "tokenFile": "C:\\ProgramData\\ReportIntelligence\\remote-token.txt",
  "tlsCertFile": "C:\\ProgramData\\ReportIntelligence\\server-cert.pem",
  "tlsKeyFile": "C:\\ProgramData\\ReportIntelligence\\server-key.pem",
  "remoteHost": "0.0.0.0",
  "remotePort": 9443,
  "allowedHosts": ["reports.example.org"]
}
```

Protect configuration, token, TLS key, and index files with account-specific filesystem permissions. Run:

```powershell
node apps/cli/dist/index.js --config C:\ProgramData\ReportIntelligence\rip.config.json serve
```

Only the named report roots are readable. HTTPS, the bearer token, allowed Host values, and Origin checks apply before MCP dispatch. Browser origins are denied by default; this deployment targets native MCP clients. The endpoint is `https://reports.example.org:9443/mcp`. There is no remote shutdown command. Token rotation requires replacing the token file and restarting the host.

Limit network access to intended clients through existing firewall/network policy. The installer does not create firewall exceptions or change machine-wide certificate trust.

## Linux/macOS or another Windows client

Install the public Node packages or build the public checkout. Transfer the bearer token through an approved secure channel into a user-only file on the client. Configure:

```sh
export RIP_REMOTE_URL=https://reports.example.org:9443/mcp
export RIP_REMOTE_TOKEN_FILE="$HOME/.config/report-intelligence/remote-token.txt"
# Only for a private CA: set before starting Node; keep TLS verification enabled.
export NODE_EXTRA_CA_CERTS=/path/to/organization-ca.pem
node apps/cli/dist/index.js doctor --report 'C:\reports\example.rpt' --json
node apps/cli/dist/index.js read 'C:\reports\example.rpt'
node apps/cli/dist/index.js search Invoice --paths 'C:\reports'
```

For an MCP agent, start `apps/mcp-server/dist/index.js` over stdio with those environment settings. The proxy authenticates to the HTTPS endpoint and forwards the normal tools; it does not attempt to resolve Windows report paths on the client. Local Crystal installation is unnecessary on the remote client.

Authentication failures, invalid certificates, certificate hostname mismatches, HTTP endpoints, and redirects fail closed. Use the hostname on the certificate and never set `NODE_TLS_REJECT_UNAUTHORIZED=0`.

## Configuration precedence

Built-in defaults < `rip.config.json` in the working directory or explicit `RIP_CONFIG_PATH` < environment variables < CLI `--config`, `--worker`, and `--reports` overrides. Relative filesystem paths in JSON resolve against the JSON file's directory. Secrets are referenced through files, not supplied as command-line arguments.

JSON keys: `workerPath`, `workerArgs`, `allowedReportRoots`, `maxReportBytes`, `indexPath`, `remoteUrl`, `tokenFile`, `tlsCertFile`, `tlsKeyFile`, `remoteHost`, `remotePort`, `allowedHosts`, and `allowedOrigins`.

Environment equivalents: `CRYSTAL_WORKER_PATH`, `CRYSTAL_WORKER_ARGS`, `RIP_ALLOWED_REPORT_ROOTS`, `RIP_MAX_REPORT_BYTES`, `RIP_INDEX_PATH`, `RIP_REMOTE_URL`, `RIP_REMOTE_TOKEN_FILE`, `RIP_TLS_CERT_FILE`, `RIP_TLS_KEY_FILE`, `RIP_REMOTE_HOST`, `RIP_REMOTE_PORT`, `RIP_REMOTE_ALLOWED_HOSTS`, and `RIP_REMOTE_ALLOWED_ORIGINS`. Host/origin lists use commas; report roots use the host OS path delimiter. Existing worker timeout variables remain supported.

The search cache contains redacted report definitions and business metadata. It is bounded, written atomically, and invalidated by report content hashes and worker identity. Configure a restricted cache location, or use `RIP_INDEX_PATH=off` for an in-memory index without disk persistence. Per-file failures and search truncation are returned explicitly.

## Optional Windows service

The package includes a small public .NET Framework service launcher. It hosts Node and the same HTTPS MCP entry point; SAP adapter code remains private. From an elevated PowerShell session in the checkout:

```powershell
.\apps\mcp-server\service\Install-RipService.ps1 `
  -ConfigPath C:\ProgramData\ReportIntelligence\rip.config.json
```

The installer compiles with Windows' .NET Framework compiler, refuses to replace an existing service/executable, registers a stopped automatic service as NetworkService, protects its executable directory, and creates a bounded log location. It does not start the service or grant report-directory access automatically.

Grant NetworkService read access to Node, the server package, worker/runtime, config, token, TLS key, and the intended report roots; grant write access only to the chosen cache/log directories. Then:

```powershell
Start-Service ReportIntelligence
Get-Service ReportIntelligence
node apps/cli/dist/index.js --config C:\path\to\client-config.json doctor --report C:\reports\example.rpt --json
Stop-Service ReportIntelligence
# When removing this optional deployment:
sc.exe delete ReportIntelligence
```

Use `-BuildOnly -InstallDirectory C:\path\to\new-build-directory` to compile without elevation or service registration. The launcher's `--console <node.exe> <server-entry.js> <config.json>` mode permits startup/shutdown smoke testing without installing a service. SCM/account permissions, certificates, firewall access, and native client deployment remain environment-specific acceptance checks.
