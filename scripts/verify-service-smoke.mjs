import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

if (process.platform !== "win32") throw new Error("Service smoke test requires Windows");
const run = promisify(execFile);
const root = process.cwd();
const temporary = await mkdtemp(path.join(tmpdir(), "rip-service-smoke-"));
const entry = path.join(root, "apps/mcp-server/dist/index.js");
const executable = path.join(temporary, "RipService.exe");
const config = path.join(temporary, "config.json");
const tokenFile = path.join(temporary, "token.txt");
const cert = path.join(root, "tests/fixtures/tls/localhost-cert.txt");
const report = path.join(temporary, "local-copy.rpt");
const compiler = path.join(process.env.WINDIR, "Microsoft.NET/Framework64/v4.0.30319/csc.exe");
const env = { ...process.env };
for (const key of Object.keys(env)) if (/^(RIP_|CRYSTAL_)/.test(key)) delete env[key];
let child;
const client = new Client({ name: "rip-service-smoke", version: "1" });
try {
  await run(compiler, ["/nologo", "/target:exe", `/out:${executable}`, "/reference:System.ServiceProcess.dll", path.join(root, "apps/mcp-server/service/RipService.cs")]);
  await copyFile(path.resolve(process.env.CRYSTAL_TEST_REPORT ?? "Orders10k.rpt"), report);
  await writeFile(tokenFile, "public-smoke-test-token-01234567890123456789");
  await writeFile(config, JSON.stringify({
    workerPath: path.join(root, "distributions/crystal-worker-community-win32-x64/bin/CrystalWorker.exe"),
    allowedReportRoots: [temporary], tokenFile, tlsCertFile: cert,
    tlsKeyFile: path.join(root, "tests/fixtures/tls/localhost-key.txt"), indexPath: path.join(temporary, "index.json"),
    remoteHost: process.env.RIP_VERIFY_LINUX ? "0.0.0.0" : "127.0.0.1", remotePort: 0, allowedHosts: ["localhost", "127.0.0.1"],
  }));
  child = spawn(executable, ["--console", process.execPath, entry, config], { env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  let port;
  for (let attempt = 0; attempt < 100; attempt++) {
    const logs = await readFile(path.join(temporary, "logs/service.log"), "utf8").catch(() => "");
    const match = /HTTPS port (\d+)/.exec(logs);
    if (match) { port = Number(match[1]); break; }
    if (child.exitCode !== null) throw new Error("Service console host exited before becoming ready");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(port, "Service did not become ready");
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [entry], stderr: "pipe", env: {
    ...env, RIP_REMOTE_URL: `https://127.0.0.1:${port}/mcp`, RIP_REMOTE_TOKEN_FILE: tokenFile, NODE_EXTRA_CA_CERTS: cert,
  } }));
  const result = await client.callTool({ name: "read_metadata", arguments: { filePath: report } });
  assert.notEqual(result.isError, true);
  await client.close();
  let linuxVerified = false;
  if (process.env.RIP_VERIFY_LINUX) {
    // A native Linux MCP client verifies the Windows TLS endpoint without disabling certificate checks.
    const python = path.join(temporary, "linux-client.py");
    await writeFile(python, `import http.client, ssl, socket, json, sys, subprocess\nport=int(sys.argv[1])\ncert,tokenfile,report=sys.argv[2:]\ngateway=subprocess.check_output(['ip','-4','route','show','default'],text=True).split()[2]\nctx=ssl.create_default_context(cafile=cert)\ntoken=open(tokenfile).read().strip()\ndef call(body):\n conn=http.client.HTTPSConnection('localhost',port,context=ctx,timeout=8)\n conn.sock=ctx.wrap_socket(socket.create_connection((gateway,port),timeout=8),server_hostname='localhost')\n conn.request('POST','/mcp',json.dumps(body),{'Authorization':'Bearer '+token,'Content-Type':'application/json','Accept':'application/json, text/event-stream','MCP-Protocol-Version':'2025-03-26'})\n response=conn.getresponse(); payload=json.loads(response.read()); assert response.status==200, response.status; conn.close(); return payload\ncall({'jsonrpc':'2.0','id':1,'method':'initialize','params':{'protocolVersion':'2025-03-26','capabilities':{},'clientInfo':{'name':'native-linux-test','version':'1'}}})\nresult=call({'jsonrpc':'2.0','id':2,'method':'tools/call','params':{'name':'read_metadata','arguments':{'filePath':report}}})\nassert not result['result'].get('isError',False)\nprint('native-linux-https-mcp-read-passed')\n`);
    const linuxPath = async (file) => (await run("wsl.exe", ["-d", "kali-linux", "--exec", "wslpath", "-a", file])).stdout.trim();
    const output = await run("wsl.exe", ["-d", "kali-linux", "--exec", "python3", await linuxPath(python), String(port), await linuxPath(cert), await linuxPath(tokenFile), report], { timeout: 30_000 });
    assert.match(output.stdout, /native-linux-https-mcp-read-passed/);
    linuxVerified = true;
  }
  child.stdin.end("\n");
  const exit = await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error("Service did not stop gracefully")), 15_000); child.once("exit", (code) => { clearTimeout(timer); resolve(code); }); });
  assert.equal(exit, 0);
  process.stdout.write(`${JSON.stringify({ serviceHostCompiled: true, consoleStartupPassed: true, authenticatedRealReportReadPassed: true, gracefulShutdownPassed: true, nativeLinuxClientPassed: linuxVerified, scmServiceRegistered: false }, null, 2)}\n`);
} finally {
  await client.close();
  if (child && child.exitCode === null) { child.kill(); await new Promise((resolve) => child.once("exit", resolve)); }
  assert.ok(temporary.startsWith(path.join(tmpdir(), "rip-service-smoke-")));
  await rm(temporary, { recursive: true, force: true });
}
