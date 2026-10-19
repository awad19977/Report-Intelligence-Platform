import { createHash } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { analyzeDependencies, generateDocumentation, searchInReport, validateStructure, type CrystalWorkerClient } from "@report-intelligence/crystal-client";
import { z } from "zod";
import { discoverReports, ReportIndex } from "./report-index.js";

const kinds = ["all", "metadata", "table", "field", "formula", "parameter", "sql", "object", "text", "runningTotal", "customFunction"] as const;
const search = {
  query: z.string().min(1).max(512),
  kind: z.enum(kinds).default("all"),
  caseSensitive: z.boolean().default(false),
  limit: z.number().int().min(1).max(1000).default(100),
};
const single = z.object({ filePath: z.string().min(1) }).strict();
const inReport = z.object({ ...single.shape, ...search }).strict();
const collection = z.object({ ...search, roots: z.array(z.string().min(1)).min(1).max(20).optional(), maxReports: z.number().int().min(1).max(1000).default(100) }).strict();
const definitions = [
  ["analyze_dependencies", "Build a deterministic dependency graph from extracted report metadata"],
  ["generate_documentation", "Generate Markdown documentation from extracted report metadata"],
  ["search_in_report", "Search names, formulas, SQL, prompts and text within one report"],
  ["search_reports", "Search allowed report roots using an incremental content-hash index"],
  ["validate_report", "Validate extracted structure and references; does not compile or execute a report"],
  ["check_integrity", "Check source SHA-256 preservation during a structural read"],
] as const;

export const analysisToolDefinitions = definitions.map(([name, description]) => ({
  name, description, annotations: { readOnlyHint: true },
  inputSchema: {
    type: "object" as const, additionalProperties: false,
    properties: name === "search_reports" ? {
      query: { type: "string", minLength: 1, maxLength: 512 },
      kind: { type: "string", enum: kinds }, caseSensitive: { type: "boolean" },
      limit: { type: "integer", minimum: 1, maximum: 1000 },
      roots: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 20 },
      maxReports: { type: "integer", minimum: 1, maximum: 1000 },
    } : name === "search_in_report" ? {
      filePath: { type: "string" }, query: { type: "string", minLength: 1, maxLength: 512 },
      kind: { type: "string", enum: kinds }, caseSensitive: { type: "boolean" },
      limit: { type: "integer", minimum: 1, maximum: 1000 },
    } : { filePath: { type: "string" } },
    required: name === "search_reports" ? ["query"] : name === "search_in_report" ? ["filePath", "query"] : ["filePath"],
  },
}));

export class AnalysisTools {
  constructor(
    private readonly worker: CrystalWorkerClient,
    private readonly roots: string[],
    private readonly index: ReportIndex,
    private readonly authorize: (file: string) => Promise<string>,
  ) {}
  has(name: string) { return definitions.some(([candidate]) => candidate === name); }

  async call(name: string, args: unknown) {
    if (name === "search_reports") return this.searchCollection(collection.parse(args));
    const input = name === "search_in_report" ? inReport.parse(args) : single.parse(args);
    const filePath = await this.authorize(input.filePath);
    const before = name === "check_integrity" ? createHash("sha256").update(await readFile(filePath)).digest("hex") : undefined;
    const result = await this.worker.readReportResult(filePath);
    switch (name) {
      case "analyze_dependencies": return { data: analyzeDependencies(result.data), warnings: result.warnings };
      case "generate_documentation": return { data: { format: "markdown", content: generateDocumentation(result.data, result.warnings) }, warnings: result.warnings };
      case "search_in_report": {
        const searchInput = inReport.parse(args);
        return { data: searchInReport(result.data, searchInput.query, searchInput), warnings: result.warnings };
      }
      case "check_integrity": {
        const after = createHash("sha256").update(await readFile(filePath)).digest("hex");
        return { data: { sha256Before: before, sha256After: after, unchanged: before === after, structure: validateStructure(result.data) }, warnings: result.warnings };
      }
      default: return { data: validateStructure(result.data), warnings: result.warnings };
    }
  }

  private async searchCollection(input: z.infer<typeof collection>) {
    const roots = await Promise.all((input.roots ?? this.roots).map(async (root) => {
      const canonical = await realpath(path.resolve(root));
      if (!this.roots.some((allowed) => {
        const relative = path.relative(allowed, canonical);
        return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
      })) throw new z.ZodError([{ code: "custom", path: ["roots"], message: "Search root is outside configured roots" }]);
      if (!(await stat(canonical)).isDirectory()) throw new z.ZodError([{ code: "custom", path: ["roots"], message: "Search roots must be directories" }]);
      return canonical;
    }));
    const discovered = await discoverReports(roots, input.maxReports);
    const failures = [...discovered.failures];
    const matches: Array<{ filePath: string; scope: string; kind: string; path: string; value: string }> = [];
    let cacheHits = 0;
    let indexed = 0;
    let totalMatches = 0;
    const warnings: Array<{ code: string; message: string; path?: string }> = [];
    for (const file of discovered.files) {
      try {
        const authorized = await this.authorize(file);
        const result = await this.index.get(authorized, () => this.worker.readReportResult(authorized));
        indexed++;
        if (result.cacheHit) cacheHits++;
        warnings.push(...result.warnings.map((warning) => ({ ...warning, path: `${authorized}:${warning.path ?? "report"}` })));
        const found = searchInReport(result.data, input.query, { ...input, limit: input.limit });
        totalMatches += found.totalMatches;
        for (const entry of found.matches) if (matches.length < input.limit) matches.push({ filePath: authorized, ...entry });
      } catch (error) { failures.push({ path: file, code: typeof error === "object" && error !== null && "code" in error ? String(error.code) : "INDEX_FAILED" }); }
    }
    // Only prune after an exhaustive scan of all configured roots, not a partial query.
    if (!input.roots && !discovered.truncated && failures.length === 0) await this.index.prune(new Set(discovered.files));
    return { data: { matches, totalMatches, indexed, cacheHits, failures, truncated: discovered.truncated || totalMatches > matches.length }, warnings };
  }
}
