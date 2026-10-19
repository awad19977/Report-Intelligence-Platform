import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CrystalReportSchema } from "@report-intelligence/crystal-client";
import { discoverReports, ReportIndex } from "../src/report-index.js";

describe("incremental index", () => {
  it("persists redacted data, reuses unchanged files, detects changed bytes and ignores deleted files", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "rip-index-"));
    try {
      const source = path.join(root, "report.rpt");
      const cache = path.join(root, "index.json");
      await writeFile(source, "first");
      const fixture = JSON.parse(await readFile(new URL("../../../tests/fixtures/crystal/mock-report.golden.json", import.meta.url), "utf8"));
      const report = CrystalReportSchema.parse(fixture.report);
      report.parameters[0]!.name = "Password";
      report.parameters[0]!.defaultValue = "should-not-persist";
      let reads = 0;
      const read = async () => { reads++; return { data: report, warnings: [] }; };
      const index = new ReportIndex(cache, "test");
      expect((await index.get(source, read)).cacheHit).toBe(false);
      expect((await new ReportIndex(cache, "test").get(source, read)).cacheHit).toBe(true);
      expect(reads).toBe(1);
      expect(await readFile(cache, "utf8")).not.toContain("should-not-persist");
      await writeFile(source, "other");
      expect((await index.get(source, read)).cacheHit).toBe(false);
      expect(reads).toBe(2);
      expect((await discoverReports([root], 100)).files).toEqual([source]);
      await rm(source);
      expect((await discoverReports([root], 100)).files).toEqual([]);
      await index.prune(new Set());
      expect(JSON.parse(await readFile(cache, "utf8")).entries).toEqual({});
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});
