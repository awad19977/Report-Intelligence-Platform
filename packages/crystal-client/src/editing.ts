import { z } from "zod";

export const EDIT_CAPABILITY = "experimental_text_edit_v1";
export const EditOperationIdSchema = z.string().regex(/^[A-Za-z0-9_-]{16,100}$/);
export const TextEditSchema = z.object({
  kind: z.literal("set_text"),
  target: z.object({ scope: z.literal("main"), sectionName: z.string().min(1).max(256), objectName: z.string().min(1).max(256) }).strict(),
  text: z.string().max(4096).refine((text) => !/[\u0000-\u001f\u007f]/.test(text), "Only single-line plain text is supported"),
}).strict();
const common = {
  sourcePath: z.string().min(1), outputPath: z.string().min(1),
  expectedSourceSha256: z.string().regex(/^[a-fA-F0-9]{64}$/).transform((value) => value.toLowerCase()),
  operationId: EditOperationIdSchema,
};
export const ReportEditInputSchema = z.discriminatedUnion("mode", [
  z.object({ ...common, mode: z.literal("save_as"), edits: z.array(TextEditSchema).max(0).default([]) }).strict(),
  z.object({ ...common, mode: z.literal("edit"), edits: z.array(TextEditSchema).min(1).max(20) }).strict(),
]).superRefine((input, ctx) => {
  const targets = new Set<string>();
  for (const edit of input.edits) {
    const key = JSON.stringify(edit.target);
    if (targets.has(key)) ctx.addIssue({ code: "custom", path: ["edits"], message: "Duplicate edit target" });
    targets.add(key);
  }
});
export const EditDiffSchema = z.object({ target: TextEditSchema.shape.target, before: z.string(), after: z.string() }).strict();
export const ReportEditPreviewSchema = z.object({
  operationId: EditOperationIdSchema, sourceSha256: z.string().length(64), outputPath: z.string(),
  changes: z.array(EditDiffSchema), verificationScope: z.string(),
}).strict();
export const ReportEditResultSchema = z.object({
  operationId: EditOperationIdSchema, sourceSha256Before: z.string().length(64), sourceSha256After: z.string().length(64),
  outputPath: z.string(), outputSha256: z.string().length(64), verified: z.literal(true),
  changes: z.array(EditDiffSchema), normalizations: z.array(z.string()), verificationScope: z.string(),
}).strict();
export const EditOperationStatusSchema = z.object({
  operationId: EditOperationIdSchema,
  state: z.enum(["not_found", "interrupted", "verified_pending_publication", "completed", "failed"]),
  result: ReportEditResultSchema.optional(),
}).strict();
export type ReportEditInput = z.input<typeof ReportEditInputSchema>;
export type ReportEditResult = z.infer<typeof ReportEditResultSchema>;
