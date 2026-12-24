import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CrystalWorkerClient } from "../src/client.js";
import { ReportEditInputSchema, type ReportEditInput } from "../src/editing.js";

const mock = fileURLToPath(new URL("./fixtures/mock-edit-worker.mjs", import.meta.url));
const input: ReportEditInput = { mode: "edit", operationId: "operation-test-123456", sourcePath: "C:/reports/source.rpt", outputPath: "C:/reports/new.rpt", expectedSourceSha256: "a".repeat(64), edits: [{ kind: "set_text", target: { scope: "main", sectionName: "Header", objectName: "Text1" }, text: "New heading" }] };

describe("experimental editing contracts and lifecycle", () => {
  it("rejects unknown fields, empty edit batches, duplicate targets and control characters", () => {
    for (const invalid of [{ ...input, unexpected: true }, { ...input, edits: [] }, { ...input, edits: [...input.edits, ...input.edits] }, { ...input, edits: [{ ...input.edits[0], text: "First\nsecond" }] }]) expect(ReportEditInputSchema.safeParse(invalid).success).toBe(false);
    expect(ReportEditInputSchema.safeParse({ ...input, mode: "save_as", edits: [] }).success).toBe(true);
  });
  it("hides writes from old workers and rejects the request before sending an edit command", async () => {
    const client = new CrystalWorkerClient({ workerPath: process.execPath, workerArgs: [mock], env: { MOCK_SUPPORTS_EDITOR: "false" } });
    try { await client.connect(); await expect(client.editReport(input)).rejects.toMatchObject({ code: "UNSUPPORTED_FEATURE", retryable: false }); }
    finally { await client.disconnect(); }
  });
  it.each(["hang", "exit", "invalid"])("treats a %s mutation reply as unknown, never retryable, and sends it once", async (action) => {
    const root = await mkdtemp(path.join(tmpdir(), "rip-edit-client-"));
    const log = path.join(root, "commands.log");
    const client = new CrystalWorkerClient({ workerPath: process.execPath, workerArgs: [mock], requestTimeoutMs: 100, env: { MOCK_EDIT_ACTION: action, MOCK_EDIT_LOG: log } });
    try {
      await client.connect();
      await expect(client.editReport(input)).rejects.toMatchObject({ code: "EDIT_OUTCOME_UNKNOWN", retryable: false });
      await client.disconnect();
      await client.connect();
      expect((await client.getEditOperation(input.operationId)).data.state).toBe("interrupted");
      expect((await readFile(log, "utf8")).split("\n").filter((command) => command === "edit_report")).toHaveLength(1);
    } finally { await client.disconnect(); await rm(root, { recursive: true, force: true }); }
  });
});
