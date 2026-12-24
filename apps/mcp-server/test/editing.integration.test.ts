import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { expect, it } from "vitest";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const entry = path.join(root, "apps/mcp-server/dist/index.js");
const mock = path.join(root, "packages/crystal-client/test/fixtures/mock-edit-worker.mjs");

it.each([{ enabled: "false", supported: "true", expected: false }, { enabled: "true", supported: "false", expected: false }, { enabled: "true", supported: "true", expected: true }])("negotiates editing only with explicit configuration and capabilities: $enabled/$supported", async ({ enabled, supported, expected }) => {
  const directory = await mkdtemp(path.join(tmpdir(), "rip-edit-mcp-"));
  const client = new Client({ name: "editor-test", version: "1" });
  try {
    const outputs = path.join(directory, "outputs"); await mkdir(outputs);
    const source = path.join(directory, "source.rpt"); await writeFile(source, "mock source");
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [entry], stderr: "pipe", cwd: root, env: {
      ...process.env, RIP_REMOTE_URL: "", CRYSTAL_WORKER_PATH: process.execPath, CRYSTAL_WORKER_ARGS: JSON.stringify([mock]),
      RIP_ENABLE_REPORT_EDITING: enabled, RIP_ALLOWED_WRITE_ROOTS: outputs, RIP_ALLOWED_REPORT_ROOTS: directory,
      MOCK_SUPPORTS_EDITOR: supported, RIP_INDEX_PATH: "off", LOG_LEVEL: "error",
    } as Record<string, string> }));
    expect((await client.listTools()).tools.some((tool) => tool.name === "edit_report")).toBe(expected);
    const args = { mode: "edit", operationId: "operation-test-123456", sourcePath: source, outputPath: path.join(outputs, "new.rpt"), expectedSourceSha256: "a".repeat(64), edits: [{ kind: "set_text", target: { scope: "main", sectionName: "Header", objectName: "Text1" }, text: "New heading" }] };
    const result = CallToolResultSchema.parse(await client.callTool({ name: "preview_report_edits", arguments: args }));
    expect(!!result.isError).toBe(!expected);
    if (expected) {
      const outside = CallToolResultSchema.parse(await client.callTool({ name: "preview_report_edits", arguments: { ...args, outputPath: path.join(directory, "outside.rpt") } }));
      expect(JSON.stringify(outside)).toContain("FILE_OUTSIDE_ALLOWED_ROOTS");
      expect(await readFile(source, "utf8")).toBe("mock source");
    }
  } finally { await client.close(); await rm(directory, { recursive: true, force: true }); }
});
