import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CrystalWorkerClient } from "@report-intelligence/crystal-client";

if (process.platform !== "win32") throw new Error("Real editing verification requires Windows");
const root = process.cwd();
const original = path.resolve(process.env.CRYSTAL_TEST_REPORT ?? "Orders10k.rpt");
const worker = path.resolve(process.env.CRYSTAL_EDIT_WORKER_PATH ?? "../Report-Intelligence-Commercial/workers/crystal-worker/bin/Editor/CrystalWorker.exe");
const hash = async (file) => createHash("sha256").update(await readFile(file)).digest("hex");
const originalHash = await hash(original);
const temporary = await mkdtemp(path.join(tmpdir(), "rip-v2-"));
const sourceDirectory = path.join(temporary, "sources");
const outputs = path.join(temporary, "outputs");
const journal = path.join(temporary, "journal");
await mkdir(sourceDirectory); await mkdir(outputs);
const source = path.join(sourceDirectory, "source.rpt");
await copyFile(original, source);
const env = { ...process.env, CRYSTAL_WORKER_PATH: worker, CRYSTAL_WORKER_ARGS: "[]", RIP_REMOTE_URL: "", RIP_ENABLE_REPORT_EDITING: "true", RIP_ALLOWED_REPORT_ROOTS: sourceDirectory, RIP_ALLOWED_WRITE_ROOTS: outputs, RIP_EDIT_JOURNAL_ROOT: journal, RIP_INDEX_PATH: "off", LOG_LEVEL: "error" };
let client;
async function connect() {
  const value = new Client({ name: "rip-v2-real-verification", version: "1" });
  const transport = new StdioClientTransport({ command: process.execPath, args: [path.join(root, "apps/mcp-server/dist/index.js")], env, stderr: "pipe" });
  let diagnostics = "";
  transport.stderr?.on("data", (chunk) => { diagnostics = (diagnostics + String(chunk)).slice(-4000); });
  try { await value.connect(transport); }
  catch (error) { await value.close(); throw new Error(`MCP startup failed: ${diagnostics}`, { cause: error }); }
  return value;
}
async function call(name, args, expectedCode) {
  const result = await client.callTool({ name, arguments: args });
  const data = JSON.parse(result.content[0].text);
  if (expectedCode) { assert.equal(result.isError, true); assert.equal(data.error.code, expectedCode, JSON.stringify(data)); }
  else assert.notEqual(result.isError, true, `${name}: ${JSON.stringify(data)}`);
  return data;
}
const exists = async (file) => stat(file).then(() => true, () => false);
try {
  client = await connect();
  const tools = await client.listTools();
  for (const name of ["preview_report_edits", "edit_report", "get_edit_operation"]) assert.ok(tools.tools.some((tool) => tool.name === name));
  const save = { mode: "save_as", sourcePath: source, outputPath: path.join(outputs, "copy.rpt"), operationId: randomUUID(), expectedSourceSha256: originalHash, edits: [] };
  const preview = await call("preview_report_edits", save);
  assert.equal(preview.changes.length, 0);
  assert.equal(await exists(save.outputPath), false);
  const saved = await call("edit_report", save);
  assert.equal(saved.verified, true);
  assert.equal(saved.sourceSha256After, originalHash);
  const objects = await call("read_objects", { filePath: source });
  let edit;
  for (const object of objects.filter((object) => object.type === "TextObject")) {
    const candidate = { ...save, mode: "edit", operationId: randomUUID(), outputPath: path.join(outputs, "edited.rpt"), edits: [{ kind: "set_text", target: { scope: "main", sectionName: object.section, objectName: object.name }, text: "Verified v2 heading" }] };
    const result = await client.callTool({ name: "preview_report_edits", arguments: candidate });
    if (!result.isError) { edit = candidate; break; }
  }
  assert.ok(edit, "The local test report needs a supported plain-text object");
  const changed = await call("edit_report", edit);
  assert.equal(changed.verified, true);
  // Reopen through the independent public reader. Output roots do not implicitly grant read access.
  const sourceOutput = path.join(sourceDirectory, "reopened.rpt");
  await copyFile(edit.outputPath, sourceOutput);
  const reopened = await call("read_objects", { filePath: sourceOutput });
  assert.equal(reopened.find((object) => object.name === edit.edits[0].target.objectName).text, "Verified v2 heading");
  const unchanged = await hash(edit.outputPath);
  const timestamp = (await stat(edit.outputPath)).mtimeMs;
  assert.deepEqual(await call("edit_report", edit), changed);
  assert.equal((await stat(edit.outputPath)).mtimeMs, timestamp);
  assert.equal(await hash(edit.outputPath), unchanged);
  if (process.env.RIP_V2_DEMO_ROOT) {
    const demo = path.resolve(process.env.RIP_V2_DEMO_ROOT);
    await mkdir(demo); // Deliberately fail rather than replace an existing review artifact.
    await copyFile(source, path.join(demo, "source.rpt"), constants.COPYFILE_EXCL);
    await copyFile(edit.outputPath, path.join(demo, "edited.rpt"), constants.COPYFILE_EXCL);
    await writeFile(path.join(demo, "verification.json"), JSON.stringify({ ...changed, outputPath: path.join(demo, "edited.rpt"), sourceCopy: path.join(demo, "source.rpt"), sourceCopySha256: await hash(path.join(demo, "source.rpt")) }, null, 2), { flag: "wx" });
    assert.equal(await hash(path.join(demo, "edited.rpt")), unchanged);
  }
  await call("edit_report", { ...edit, edits: [{ ...edit.edits[0], text: "Different request" }] }, "EDIT_OPERATION_CONFLICT");
  await call("edit_report", { ...edit, operationId: randomUUID() }, "EDIT_OUTPUT_EXISTS");
  await call("edit_report", { ...edit, operationId: randomUUID(), outputPath: path.join(outputs, "stale.rpt"), expectedSourceSha256: "0".repeat(64) }, "EDIT_SOURCE_CONFLICT");
  await call("edit_report", { ...edit, operationId: randomUUID(), outputPath: path.join(temporary, "outside.rpt") }, "FILE_OUTSIDE_ALLOWED_ROOTS");
  await call("edit_report", { ...edit, operationId: randomUUID(), outputPath: path.join(outputs, "missing.rpt"), edits: [{ ...edit.edits[0], target: { ...edit.edits[0].target, objectName: "ObjectDoesNotExist" } }] }, "EDIT_TARGET_NOT_FOUND");
  assert.equal(await exists(path.join(outputs, "missing.rpt")), false);
  await client.close(); client = await connect();
  const status = await call("get_edit_operation", { operationId: edit.operationId });
  assert.equal(status.state, "completed");
  assert.deepEqual(status.result, changed);
  const direct = new CrystalWorkerClient({ workerPath: worker, env });
  try {
    await direct.connect();
    await assert.rejects(direct.previewReportEdits({ ...edit, operationId: randomUUID(), outputPath: path.join(temporary, "direct-outside.rpt") }), { code: "FILE_OUTSIDE_ALLOWED_ROOTS" });
  } finally { await direct.disconnect(); }
  const batch = { ...edit, operationId: randomUUID(), outputPath: path.join(outputs, "batch.rpt"), edits: [edit.edits[0], { ...edit.edits[0], target: { ...edit.edits[0].target, objectName: "MissingSecondTarget" } }] };
  await call("edit_report", batch, "EDIT_TARGET_NOT_FOUND");
  assert.equal(await exists(batch.outputPath), false);
  let strictStressRejection = false;
  const stress = path.resolve("HIS_ClaimOfCustomerSummary.rpt");
  if (await exists(stress)) {
    const stressHash = await hash(stress);
    const localStress = path.join(sourceDirectory, "stress.rpt"); await copyFile(stress, localStress);
    const rejected = { ...save, sourcePath: localStress, expectedSourceSha256: stressHash, operationId: randomUUID(), outputPath: path.join(outputs, "rejected-stress.rpt") };
    await call("preview_report_edits", { ...rejected, mode: "edit", edits: [{ kind: "set_text", target: { scope: "main", sectionName: "ReportHeaderSection2", objectName: "Text24" }, text: "Must not replace embedded fields" }] }, "EDIT_UNSUPPORTED_TARGET");
    await call("edit_report", rejected, "EDIT_VERIFICATION_FAILED");
    assert.equal(await exists(rejected.outputPath), false);
    assert.equal(await hash(localStress), stressHash); assert.equal(await hash(stress), stressHash);
    strictStressRejection = true;
  }
  await writeFile(edit.outputPath, "output changed externally");
  await call("get_edit_operation", { operationId: edit.operationId }, "EDIT_OPERATION_CONFLICT");
  await call("edit_report", edit, "EDIT_OPERATION_CONFLICT");
  const faultWorker = path.resolve(process.env.CRYSTAL_EDIT_FAULT_WORKER_PATH ?? "../Report-Intelligence-Commercial/workers/crystal-worker/bin/EditorTests/CrystalWorker.exe");
  let crashRecoveryPassed = false;
  if (await exists(faultWorker)) {
    for (const phase of ["verified", "published"]) {
      await client.close(); env.CRYSTAL_WORKER_PATH = faultWorker; env.RIP_EDITOR_TEST_EXIT_AT = phase; client = await connect();
      const interrupted = { ...edit, operationId: randomUUID(), outputPath: path.join(outputs, `crash-${phase}.rpt`) };
      await call("edit_report", interrupted, "EDIT_OUTCOME_UNKNOWN");
      const progress = await call("get_edit_operation", { operationId: interrupted.operationId });
      assert.equal(progress.state, phase === "verified" ? "verified_pending_publication" : "completed");
      assert.equal(await exists(interrupted.outputPath), phase === "published");
      const recovered = await call("edit_report", interrupted);
      assert.equal(recovered.verified, true);
      assert.equal((await call("get_edit_operation", { operationId: interrupted.operationId })).state, "completed");
    }
    crashRecoveryPassed = true;
  }
  assert.equal(await hash(source), originalHash);
  assert.equal(await hash(original), originalHash);
  assert.ok(!(await readdir(outputs)).some((file) => file.startsWith(".rip-edit-")));
  const evidence = { noOpSaveAsPassed: true, previewDidNotSave: true, textEditReadBackPassed: true, sdkDefinitionComparisonPassed: true, sourceHashesUnchanged: true, outputNoClobberPassed: true, staleSourceRejected: true, invalidTargetPublishesNothing: true, partialBatchPublishesNothing: true, writeRootsEnforcedByHostAndWorker: true, replayDidNotRewriteOutput: true, externallyChangedOutputDetected: true, crossProcessStatusPassed: true, strictStressRejection, crashRecoveryPassed, cleanupPassed: true };
  if (process.env.RIP_V2_EVIDENCE_OUTPUT) await writeFile(process.env.RIP_V2_EVIDENCE_OUTPUT, `${JSON.stringify(evidence, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
} finally {
  await client?.close();
  assert.equal(await hash(original), originalHash);
  assert.ok(temporary.startsWith(path.join(tmpdir(), "rip-v2-")));
  await rm(temporary, { recursive: true, force: true });
}
