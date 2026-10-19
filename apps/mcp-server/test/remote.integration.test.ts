import { spawn } from "node:child_process";
import { readFile, mkdtemp, rm, writeFile, copyFile } from "node:fs/promises";
import { request } from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const entry = path.join(root, "apps/mcp-server/dist/index.js");
const cert = path.join(root, "tests/fixtures/tls/localhost-cert.txt");
const key = path.join(root, "tests/fixtures/tls/localhost-key.txt");
const mock = path.join(root, "packages/crystal-client/test/fixtures/mock-worker.mjs");
const cases = [{ name: "mock", worker: process.execPath, args: [mock], source: undefined as string | undefined }];
if (process.env["CRYSTAL_WORKER_PATH"] && process.env["CRYSTAL_TEST_REPORT"]) cases.push({ name: "real Crystal", worker: process.env["CRYSTAL_WORKER_PATH"]!, args: [], source: process.env["CRYSTAL_TEST_REPORT"] });

describe("TLS remote MCP and portable stdio proxy", () => {
  it.each(cases)("$name: authenticates before tool access, enforces roots, and preserves tool contracts", async (testCase) => {
    const directory = await mkdtemp(path.join(tmpdir(), "rip-remote-"));
    const outsideDirectory = await mkdtemp(path.join(tmpdir(), "rip-remote-outside-"));
    const outsideReport = path.join(outsideDirectory, "outside.rpt");
    await writeFile(outsideReport, "unauthorized");
    const token = "public-test-token-01234567890123456789";
    const tokenFile = path.join(directory, "token.txt");
    await writeFile(tokenFile, token);
    const reportFile = path.join(directory, "sample.rpt");
    if (testCase.source) await copyFile(testCase.source, reportFile);
    else await writeFile(reportFile, "mock");
    const child = spawn(process.execPath, [entry, "serve"], { cwd: root, windowsHide: true, env: {
      ...process.env, CRYSTAL_WORKER_PATH: testCase.worker, CRYSTAL_WORKER_ARGS: JSON.stringify(testCase.args),
      RIP_ALLOWED_REPORT_ROOTS: directory, RIP_INDEX_PATH: path.join(directory, "index.json"),
      RIP_REMOTE_URL: "", RIP_REMOTE_TOKEN_FILE: tokenFile, RIP_TLS_CERT_FILE: cert, RIP_TLS_KEY_FILE: key,
      RIP_REMOTE_HOST: "127.0.0.1", RIP_REMOTE_PORT: "0", LOG_LEVEL: "error",
    }, stdio: ["pipe", "pipe", "pipe"] });
    const client = new Client({ name: "remote-test", version: "1" });
    try {
      const port = await new Promise<number>((resolve, reject) => {
        let output = "";
        const timer = setTimeout(() => reject(new Error("Remote startup timed out")), 15_000);
        child.once("exit", (code) => { clearTimeout(timer); reject(new Error(`Remote host exited: ${code}; ${output}`)); });
        child.stderr.on("data", (chunk) => { output += String(chunk); const match = /HTTPS port (\d+)/.exec(output); if (match) { clearTimeout(timer); resolve(Number(match[1])); } });
      });
      const ca = await readFile(cert);
      const status = (authorization: string, extra: Record<string, string> = {}) => new Promise<number>((resolve, reject) => {
        const req = request({ hostname: "127.0.0.1", servername: "localhost", port, path: "/mcp", method: "POST", ca,
          headers: { authorization, "Content-Type": "application/json", ...extra } }, (res) => { res.resume(); resolve(res.statusCode!); });
        req.once("error", reject); req.end("{}");
      });
      expect(await status("Bearer invalid")).toBe(401);
      expect(await status(`Bearer ${token}`, { Origin: "https://untrusted.example" })).toBe(403);
      expect(await status(`Bearer ${token}`, { Host: "untrusted.example" })).toBe(403);
      await client.connect(new StdioClientTransport({ command: process.execPath, args: [entry], cwd: root, stderr: "pipe", env: {
        ...process.env, RIP_REMOTE_URL: `https://127.0.0.1:${port}/mcp`, RIP_REMOTE_TOKEN_FILE: tokenFile, NODE_EXTRA_CA_CERTS: cert, LOG_LEVEL: "error",
      } as Record<string, string> }));
      const tools = await client.listTools();
      expect(tools.tools.map((tool) => tool.name)).toContain("analyze_dependencies");
      const result = CallToolResultSchema.parse(await client.callTool({ name: "read_report", arguments: { filePath: reportFile } }));
      expect(result.isError).not.toBe(true);
      expect(JSON.stringify(result)).not.toContain("secret-token");
      const outside = CallToolResultSchema.parse(await client.callTool({ name: "read_report", arguments: { filePath: outsideReport } }));
      expect(outside.isError).toBe(true);
      expect(JSON.stringify(outside)).toContain("FILE_OUTSIDE_ALLOWED_ROOTS");
      const search = CallToolResultSchema.parse(await client.callTool({ name: "search_reports", arguments: { query: "Patients" } }));
      expect(search.isError).not.toBe(true);
      const again = CallToolResultSchema.parse(await client.callTool({ name: "search_reports", arguments: { query: "Patients" } }));
      expect(JSON.stringify(again)).toContain('\\"cacheHits\\": 1');
    } finally {
      await client.close();
      child.kill();
      await new Promise<void>((resolve) => { if (child.exitCode !== null) resolve(); else child.once("exit", () => resolve()); });
      await rm(directory, { recursive: true, force: true });
      await rm(outsideDirectory, { recursive: true, force: true });
    }
  }, 40_000);
});
