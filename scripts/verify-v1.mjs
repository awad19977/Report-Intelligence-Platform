import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const source = path.resolve(process.env.CRYSTAL_TEST_REPORT ?? process.argv[2] ?? "Orders10k.rpt");
const hash = async (file) => createHash("sha256").update(await readFile(file)).digest("hex");
const sourceBefore = await hash(source);
const temporary = await mkdtemp(path.join(tmpdir(), "rip-v1-real-"));
const report = path.join(temporary, "local-copy.rpt");
await copyFile(source, report);
const client = new Client({ name: "rip-v1-acceptance", version: "1" });
const toolsPassed = [];
try {
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.resolve("apps/mcp-server/dist/index.js")], stderr: "pipe", env: {
    ...process.env, RIP_ALLOWED_REPORT_ROOTS: temporary, RIP_INDEX_PATH: path.join(temporary, "index.json"), LOG_LEVEL: "error", RIP_REMOTE_URL: "",
  } }));
  const tools = await client.listTools();
  assert.equal(tools.tools.length, 16);
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.notEqual(result.isError, true, `${name} failed`);
    assert.equal(result.content[0].type, "text");
    toolsPassed.push(name);
    return JSON.parse(result.content[0].text);
  };
  for (const tool of tools.tools) {
    const result = await call(tool.name, tool.name === "search_reports" ? { query: "a", roots: [temporary] }
      : tool.name === "search_in_report" ? { filePath: report, query: "a" } : { filePath: report });
    if (tool.name === "analyze_dependencies") assert.ok(result.nodes.length > 0);
    if (tool.name === "generate_documentation") assert.ok(result.content.startsWith("# "));
    if (tool.name === "check_integrity") assert.equal(result.unchanged, true);
  }
  const indexed = await call("search_reports", { query: "a", roots: [temporary] });
  assert.equal(indexed.cacheHits, 1);
  assert.equal(await hash(report), sourceBefore);
  assert.equal(await hash(source), sourceBefore);
  const evidence = { toolsPassed: [...new Set(toolsPassed)], sourceUnchanged: true, workingCopyUnchanged: true, indexedCacheHit: true, sha256: sourceBefore };
  if (process.env.RIP_V1_EVIDENCE_OUTPUT) await writeFile(process.env.RIP_V1_EVIDENCE_OUTPUT, `${JSON.stringify(evidence, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
} finally {
  await client.close();
  await rm(temporary, { recursive: true, force: true });
  assert.equal(await hash(source), sourceBefore);
}
