import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeDependencies, generateDocumentation, searchInReport, validateStructure } from "../src/intelligence.js";
import { CrystalReportSchema } from "../src/report.js";

const fixture = JSON.parse(readFileSync(new URL("../../../tests/fixtures/crystal/mock-report.golden.json", import.meta.url), "utf8"));
const report = () => CrystalReportSchema.parse(structuredClone(fixture.report));

describe("report intelligence acceptance questions", () => {
  it("answers which fields and parameters a formula depends on deterministically", () => {
    const graph = analyzeDependencies(report());
    const formula = graph.nodes.find((node) => node.name === "PatientDisplayName")!;
    const targets = graph.edges.filter((edge) => edge.from === formula.id).map((edge) => graph.nodes.find((node) => node.id === edge.to)!.name);
    expect(targets).toEqual(expect.arrayContaining(["Patients.LastName", "Patients.FirstName", "VisitId", "Title"]));
    expect(analyzeDependencies(report())).toEqual(graph);
    expect(graph.nodes.find((node) => node.name === "VisitId")?.resolved).toBe(true);
    expect(graph.nodes.find((node) => node.name === "Title")?.resolved).toBe(false);
  });
  it("answers where a table is used and returns report scope and source evidence", () => {
    const results = searchInReport(report(), "Patients", { kind: "sql" });
    expect(results.matches[0]).toMatchObject({ scope: "main", path: "dataSources.Main.commandText" });
    expect(searchInReport(report(), "patients", { caseSensitive: true }).totalMatches).toBe(0);
    expect(searchInReport(report(), "Patients", { limit: 1 }).truncated).toBe(true);
  });
  it("documents purpose, parameter inventory, lineage, subreports and warnings without secrets", () => {
    const markdown = generateDocumentation(report(), fixture.warnings);
    for (const text of ["# Sample", "VisitId", "PatientDisplayName", "subreport:VisitDetails", "UNSUPPORTED_FEATURE"]) expect(markdown).toContain(text);
    expect(markdown).not.toContain("secret-token");
    expect(markdown).not.toContain("Password=secret");
    expect(searchInReport(report(), "secret-token").totalMatches).toBe(0);
  });
  it("keeps identically named main and embedded formulas separate", () => {
    const value = report();
    value.subreports[0]!.formulas = [structuredClone(value.formulas[0]!)];
    const formulas = analyzeDependencies(value).nodes.filter((node) => node.name === "PatientDisplayName");
    expect(new Set(formulas.map((node) => node.id)).size).toBe(2);
  });
  it("reports unresolved references and dependency cycles instead of claiming formula compilation", () => {
    const value = report();
    value.formulas[0]!.dependencies.push("formula:PatientDisplayName");
    const result = validateStructure(value);
    expect(result.valid).toBe(false);
    expect(result.issues.map((issue) => issue.code)).toEqual(expect.arrayContaining(["UNRESOLVED_REFERENCE", "FORMULA_DEPENDENCY_CYCLE"]));
    expect(result.scope).toContain("does not compile");
  });
});
