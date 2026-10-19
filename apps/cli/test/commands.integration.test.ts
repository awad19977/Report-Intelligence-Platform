import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../../../", import.meta.url));
const entry = path.join(root, "apps/cli/dist/index.js");
const mock = path.join(root, "packages/crystal-client/test/fixtures/mock-worker.mjs");

describe("functional CLI commands", () => {
  it("uses shared MCP contracts for extraction, documentation, analysis and indexed search", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "rip-cli-"));
    try {
      const file = path.join(directory, "sample.rpt");
      await writeFile(file, "mock");
      const env = { ...process.env, CRYSTAL_WORKER_PATH: process.execPath, CRYSTAL_WORKER_ARGS: JSON.stringify([mock]), RIP_ALLOWED_REPORT_ROOTS: directory, RIP_INDEX_PATH: path.join(directory, "index.json"), LOG_LEVEL: "error", RIP_REMOTE_URL: "" };
      for (const name of ["read", "formulas", "parameters", "sql", "dependencies", "integrity"]) {
        const result = await run(process.execPath, [entry, name, file], { cwd: root, env });
        expect(() => JSON.parse(result.stdout)).not.toThrow();
        expect(result.stdout).not.toContain("not implemented");
        expect(result.stdout).not.toContain("secret-token");
      }
      const output = path.join(directory, "report.md");
      await run(process.execPath, [entry, "document", file, "--output", output], { cwd: root, env });
      expect(await readFile(output, "utf8")).toContain("PatientDisplayName");
      const search = await run(process.execPath, [entry, "search", "Patients", "--paths", directory], { cwd: root, env });
      expect(JSON.parse(search.stdout).totalMatches).toBeGreaterThan(0);
      const again = await run(process.execPath, [entry, "search", "Patients", "--paths", directory], { cwd: root, env });
      expect(JSON.parse(again.stdout).cacheHits).toBe(1);
      await expect(run(process.execPath, [entry, "export", file, path.join(directory, "output.pdf")], { env })).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("UNSUPPORTED_FEATURE") });
      await expect(run(process.execPath, [entry, "validate", file], { env })).rejects.toMatchObject({ code: 2, stdout: expect.stringContaining("UNRESOLVED_REFERENCE") });
    } finally { await rm(directory, { recursive: true, force: true }); }
  }, 30_000);
});
