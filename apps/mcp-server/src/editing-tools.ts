import { lstat, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { CrystalWorkerError, EDIT_CAPABILITY, EditOperationIdSchema, ReportEditInputSchema, type CrystalWorkerClient } from "@report-intelligence/crystal-client";
import { z } from "zod";

const target = { type: "object", additionalProperties: false, properties: { scope: { const: "main" }, sectionName: { type: "string", minLength: 1, maxLength: 256 }, objectName: { type: "string", minLength: 1, maxLength: 256 } }, required: ["scope", "sectionName", "objectName"] };
const schema = {
  type: "object" as const, additionalProperties: false,
  properties: {
    sourcePath: { type: "string" }, outputPath: { type: "string" }, expectedSourceSha256: { type: "string", pattern: "^[a-fA-F0-9]{64}$" },
    operationId: { type: "string", pattern: "^[A-Za-z0-9_-]{16,100}$" }, mode: { enum: ["save_as", "edit"] },
    edits: { type: "array", maxItems: 20, items: { type: "object", additionalProperties: false, properties: { kind: { const: "set_text" }, target, text: { type: "string", maxLength: 4096 } }, required: ["kind", "target", "text"] } },
  }, required: ["sourcePath", "outputPath", "expectedSourceSha256", "operationId", "mode"],
  allOf: [{ if: { properties: { mode: { const: "edit" } } }, then: { required: ["edits"], properties: { edits: { minItems: 1 } } }, else: { properties: { edits: { maxItems: 0 } } } }],
};
export const editingToolDefinitions = [
  { name: "preview_report_edits", description: "Experimental local preview of a no-op save-as or existing plain-text changes; does not save a report", annotations: { readOnlyHint: true }, inputSchema: schema },
  { name: "edit_report", description: "Experimental local save-as: preserve source, reopen and compare SDK definitions, publish only a verified new file; reconcile uncertain outcomes by operation ID", annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }, inputSchema: schema },
  { name: "get_edit_operation", description: "Inspect a durable edit operation after disconnect or timeout; does not publish a staged report", annotations: { readOnlyHint: true }, inputSchema: { type: "object" as const, additionalProperties: false, properties: { operationId: schema.properties.operationId }, required: ["operationId"] } },
];

export class EditingTools {
  constructor(private readonly worker: CrystalWorkerClient, private readonly enabled: boolean, private readonly writeRoots: string[], private readonly authorizeSource: (file: string) => Promise<string>) {}
  get available() { return this.enabled && this.worker.supports(EDIT_CAPABILITY); }
  has(name: string) { return editingToolDefinitions.some((tool) => tool.name === name); }
  async call(name: string, args: unknown) {
    if (!this.available) throw new CrystalWorkerError("UNSUPPORTED_FEATURE", "Experimental local editing is disabled or unsupported by this worker");
    if (name === "get_edit_operation") {
      const input = z.object({ operationId: EditOperationIdSchema }).strict().parse(args);
      return this.worker.getEditOperation(input.operationId);
    }
    const input = ReportEditInputSchema.parse(args);
    const sourcePath = await this.authorizeSource(input.sourcePath);
    const outputPath = await this.authorizeOutput(input.outputPath);
    if (sourcePath === outputPath || (process.platform === "win32" && sourcePath.toLowerCase() === outputPath.toLowerCase())) {
      throw new CrystalWorkerError("EDIT_ACCESS_DENIED", "Source overwrite is not supported");
    }
    // The worker checks existing outputs after journal reconciliation, allowing safe retrieval of completed operations.
    const request = { ...input, sourcePath, outputPath };
    return name === "preview_report_edits" ? this.worker.previewReportEdits(request) : this.worker.editReport(request);
  }

  private async authorizeOutput(input: string) {
    const absolute = path.resolve(input);
    const filename = path.basename(absolute);
    if (path.extname(filename).toLowerCase() !== ".rpt" || (process.platform === "win32" && (filename.includes(":") || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(filename)))) {
      throw new CrystalWorkerError("INVALID_ARGUMENT", "Output must identify a normal .rpt file");
    }
    let parent: string;
    try { parent = await realpath(path.dirname(absolute)); }
    catch { throw new CrystalWorkerError("EDIT_ACCESS_DENIED", "Output parent directory must already exist"); }
    if (!(await stat(parent)).isDirectory() || !this.writeRoots.some((root) => {
      const relative = path.relative(root, parent);
      return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
    })) throw new CrystalWorkerError("FILE_OUTSIDE_ALLOWED_ROOTS", "Output is outside the explicit write roots");
    const output = path.join(parent, filename);
    try {
      const file = await lstat(output);
      if (file.isSymbolicLink() || !file.isFile()) throw new CrystalWorkerError("EDIT_ACCESS_DENIED", "Output cannot be a link or directory");
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    return output;
  }
}
