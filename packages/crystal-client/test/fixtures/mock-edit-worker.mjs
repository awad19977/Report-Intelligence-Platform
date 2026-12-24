import { appendFileSync } from "node:fs";
import readline from "node:readline";

const protocolVersion = "1.0";
const send = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
send({ type: "ready", protocolVersion, worker: { name: "mock-editor", version: "test" }, capabilities: process.env.MOCK_SUPPORTS_EDITOR === "false" ? ["read_report", "shutdown"] : ["read_report", "shutdown", "experimental_text_edit_v1"] });
for await (const line of readline.createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const request = JSON.parse(line);
  if (process.env.MOCK_EDIT_LOG) appendFileSync(process.env.MOCK_EDIT_LOG, `${request.command}\n`);
  if (request.command === "shutdown") { send({ type: "response", protocolVersion, id: request.id, ok: true, result: { shuttingDown: true } }); break; }
  if (request.command === "edit_report") {
    if (process.env.MOCK_EDIT_ACTION === "exit") process.exit(17);
    if (process.env.MOCK_EDIT_ACTION === "invalid") send({ type: "response", protocolVersion, id: request.id, ok: true, result: { invalid: true } });
    // Hanging requests deliberately receive no success or failure reply.
    continue;
  }
  if (request.command === "get_edit_operation") {
    send({ type: "response", protocolVersion, id: request.id, ok: true, result: { operationId: request.args[0].operationId, state: "interrupted" } });
    continue;
  }
  if (request.command === "preview_report_edits") {
    const input = request.args[0];
    send({ type: "response", protocolVersion, id: request.id, ok: true, result: {
      operationId: input.operationId, sourceSha256: input.expectedSourceSha256, outputPath: input.outputPath,
      changes: input.edits.map((edit) => ({ target: edit.target, before: "Original heading", after: edit.text })), verificationScope: "Mock preview only",
    } });
    continue;
  }
  send({ type: "response", protocolVersion, id: request.id, ok: false, error: { code: "UNSUPPORTED_FEATURE", message: "Unsupported mock command", retryable: false } });
}
