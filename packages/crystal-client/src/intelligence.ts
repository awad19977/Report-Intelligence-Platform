import { redactSecrets, type CrystalReport } from "./report.js";

export interface DependencyNode { id: string; kind: string; name: string; scope: string; resolved: boolean }
export interface DependencyEdge { from: string; to: string; relation: string }
export interface DependencyGraph { nodes: DependencyNode[]; edges: DependencyEdge[] }
export interface SearchEntry { scope: string; kind: string; path: string; value: string }
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const id = (scope: string, kind: string, name: string) => `${encodeURIComponent(scope)}/${kind}:${encodeURIComponent(name)}`;

export function reportScopes(report: CrystalReport) {
  return [
    { scope: "main", report },
    ...report.subreports.map((subreport) => ({ scope: `subreport:${subreport.name}`, report: subreport })),
  ];
}

/** Edges point from a consumer to the item it depends on. Missing references stay explicit. */
export function analyzeDependencies(report: CrystalReport): DependencyGraph {
  const nodes = new Map<string, DependencyNode>();
  const edges = new Map<string, DependencyEdge>();
  function node(scope: string, kind: string, name: string, resolved = true) {
    const key = id(scope, kind, name);
    const previous = nodes.get(key);
    nodes.set(key, { id: key, kind, name, scope, resolved: resolved || previous?.resolved === true });
    return key;
  }
  function edge(from: string, to: string, relation: string) {
    const value = { from, to, relation };
    edges.set(JSON.stringify(value), value);
  }
  for (const { scope, report: current } of reportScopes(report)) {
    for (const source of current.dataSources ?? []) {
      const sourceId = node(scope, "dataSource", source.name);
      for (const table of source.tables) {
        const tableName = table.alias ?? table.name;
        const tableId = node(scope, "table", tableName);
        edge(tableId, sourceId, "belongsTo");
        for (const field of table.fields) edge(node(scope, "field", `${tableName}.${field.name}`), tableId, "belongsTo");
      }
      for (const join of source.joins) {
        edge(node(scope, "field", `${join.fromTable}.${join.fromField}`, false),
          node(scope, "field", `${join.toTable}.${join.toField}`, false), "joins");
      }
      for (const parameter of source.parameters) edge(sourceId, node(scope, "parameter", parameter.name), "uses");
    }
    for (const parameter of current.parameters ?? []) node(scope, "parameter", parameter.name);
    for (const group of current.groups ?? []) {
      edge(node(scope, "group", group.name), node(scope, "field", group.field, false), "groupsBy");
    }
    for (const summary of current.summaries ?? []) {
      edge(node(scope, "summary", summary.name), node(scope, "field", summary.field, false), "summarizes");
    }
    for (const custom of current.customFunctions ?? []) node(scope, "customFunction", custom.name);
    for (const formula of current.formulas ?? []) {
      const formulaId = node(scope, "formula", formula.name);
      const dependencies = new Set([
        ...formula.dependencies,
        ...formula.referencedFields.map((name) => `field:${name}`),
        ...formula.referencedFormulas.map((name) => `formula:${name}`),
      ]);
      for (const dependency of dependencies) {
        const split = dependency.indexOf(":");
        if (split > 0) edge(formulaId, node(scope, dependency.slice(0, split), dependency.slice(split + 1), false), "uses");
      }
    }
    for (const total of current.runningTotals ?? []) {
      const totalId = node(scope, "runningTotal", total.name);
      edge(totalId, node(scope, "field", total.field, false), "summarizes");
      if (total.groupName) edge(totalId, node(scope, "group", total.groupName, false), "resetsOn");
    }
    for (const section of current.sections ?? []) {
      const sectionId = node(scope, "section", section.name);
      if (section.groupName) {
        const groupId = node(scope, "group", section.groupName);
        edge(sectionId, groupId, "belongsTo");
        if (section.groupField) edge(groupId, node(scope, "field", section.groupField, false), "groupsBy");
      }
      for (const object of section.objects) {
        const objectId = node(scope, "object", `${section.name}/${object.name}`);
        edge(objectId, sectionId, "belongsTo");
        if (object.formulaName) edge(objectId, node(scope, "formula", object.formulaName, false), "displays");
        if (object.fieldName) edge(objectId, node(scope, "field", object.fieldName, false), "displays");
      }
    }
  }
  for (const subreport of report.subreports) {
    const subId = node("main", "subreport", subreport.name);
    for (const link of subreport.linkFields) {
      edge(subId, node("main", "field", link.mainReportField, false), "linkedFrom");
      edge(subId, node(`subreport:${subreport.name}`, "field", link.subreportField, false), "linkedTo");
      if (link.linkedParameterName) edge(subId,
        node(`subreport:${subreport.name}`, "parameter", link.linkedParameterName.replace(/^\?/, ""), false), "binds");
    }
  }
  return {
    nodes: [...nodes.values()].sort((a, b) => compare(a.id, b.id)),
    edges: [...edges.values()].sort((a, b) => compare(JSON.stringify(a), JSON.stringify(b))),
  };
}

export function searchEntries(input: CrystalReport): SearchEntry[] {
  const report = redactSecrets(input);
  const entries: SearchEntry[] = [];
  const add = (scope: string, kind: string, path: string, value: unknown) => {
    if (typeof value === "string" && value && value !== "[REDACTED]") entries.push({ scope, kind, path, value });
  };
  for (const { scope, report: current } of reportScopes(report)) {
    for (const [key, value] of Object.entries(current.metadata ?? {})) add(scope, "metadata", `metadata.${key}`, value);
    for (const source of current.dataSources ?? []) {
      add(scope, "sql", `dataSources.${source.name}.commandText`, source.commandText);
      add(scope, "sql", `dataSources.${source.name}.procedureName`, source.procedureName);
      for (const table of source.tables) {
        add(scope, "table", `dataSources.${source.name}.tables`, table.alias ?? table.name);
        for (const field of table.fields) add(scope, "field", `tables.${table.name}.fields.${field.name}`, `${table.alias ?? table.name}.${field.name}`);
      }
    }
    for (const formula of current.formulas ?? []) {
      add(scope, "formula", `formulas.${formula.name}.name`, formula.name);
      add(scope, "formula", `formulas.${formula.name}.syntax`, formula.syntax);
    }
    for (const parameter of current.parameters ?? []) {
      add(scope, "parameter", `parameters.${parameter.name}.name`, parameter.name);
      add(scope, "parameter", `parameters.${parameter.name}.prompt`, parameter.prompt);
    }
    for (const section of current.sections ?? []) for (const object of section.objects) {
      add(scope, "object", `sections.${section.name}.objects.${object.name}.name`, object.name);
      add(scope, "text", `sections.${section.name}.objects.${object.name}.text`, object.text);
      add(scope, "field", `sections.${section.name}.objects.${object.name}.fieldName`, object.fieldName);
    }
    for (const total of current.runningTotals ?? []) add(scope, "runningTotal", `runningTotals.${total.name}`, `${total.name} ${total.field}`);
    for (const [kind, value] of Object.entries(current.selection ?? {})) add(scope, "formula", `selection.${kind}`, value);
    for (const custom of current.customFunctions ?? []) add(scope, "customFunction", `customFunctions.${custom.name}`, `${custom.name}\n${custom.syntax}`);
  }
  return entries.sort((a, b) => compare(`${a.scope}/${a.path}`, `${b.scope}/${b.path}`));
}

export function searchInReport(report: CrystalReport, query: string, options: { kind?: string; caseSensitive?: boolean; limit?: number } = {}) {
  const needle = options.caseSensitive ? query : query.toLowerCase();
  const matches = searchEntries(report).filter((entry) => (options.kind === undefined || options.kind === "all" || entry.kind === options.kind)
    && (options.caseSensitive ? entry.value : entry.value.toLowerCase()).includes(needle));
  const limit = options.limit ?? 100;
  return { matches: matches.slice(0, limit).map((entry) => {
    const offset = (options.caseSensitive ? entry.value : entry.value.toLowerCase()).indexOf(needle);
    const start = Math.max(0, offset - 120);
    return { ...entry, value: `${start ? "…" : ""}${entry.value.slice(start, start + 768)}${entry.value.length > start + 768 ? "…" : ""}` };
  }), totalMatches: matches.length, truncated: matches.length > limit };
}

export function validateStructure(report: CrystalReport) {
  const issues: Array<{ code: string; path: string; message: string }> = [];
  const add = (code: string, path: string, message: string) => issues.push({ code, path, message });
  for (const { scope, report: current } of reportScopes(report)) {
    for (const key of ["formulas", "parameters", "sections"] as const) {
      const names = new Set<string>();
      for (const item of current[key] ?? []) {
        if (names.has(item.name)) add("DUPLICATE_NAME", `${scope}.${key}`, `Duplicate ${key} name: ${item.name}`);
        names.add(item.name);
      }
    }
    for (const section of current.sections ?? []) {
      const names = new Set<string>();
      for (const object of section.objects) {
        if (names.has(object.name)) add("DUPLICATE_OBJECT", `${scope}.sections.${section.name}`, `Duplicate object: ${object.name}`);
        names.add(object.name);
        if (object.width < 0 || object.height < 0) add("INVALID_GEOMETRY", `${scope}.objects.${object.name}`, "Object dimensions must not be negative");
      }
    }
  }
  const graph = analyzeDependencies(report);
  for (const node of graph.nodes.filter((node) => !node.resolved)) add("UNRESOLVED_REFERENCE", node.id, `No extracted definition for ${node.kind}: ${node.name}`);
  // Kahn's algorithm detects dependency cycles without recursive stack growth.
  const formulas = new Set(graph.nodes.filter((node) => node.kind === "formula").map((node) => node.id));
  const counts = new Map([...formulas].map((key) => [key, 0]));
  const consumers = new Map<string, string[]>();
  for (const edge of graph.edges) if (formulas.has(edge.from) && formulas.has(edge.to)) {
    counts.set(edge.from, counts.get(edge.from)! + 1);
    consumers.set(edge.to, [...(consumers.get(edge.to) ?? []), edge.from]);
  }
  const queue = [...counts].filter(([, count]) => count === 0).map(([key]) => key);
  for (let index = 0; index < queue.length; index++) for (const key of consumers.get(queue[index]!) ?? []) {
    counts.set(key, counts.get(key)! - 1);
    if (counts.get(key) === 0) queue.push(key);
  }
  if (queue.length < formulas.size) add("FORMULA_DEPENDENCY_CYCLE", "formulas", "A dependency cycle exists; formulas depending on that cycle may also be affected");
  return { valid: issues.length === 0, scope: "Extracted structure only; does not compile formulas or execute database queries", issues };
}

function cell(value: unknown): string {
  return String(value ?? "").replaceAll("\\", "\\\\").replaceAll("|", "\\|").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replace(/[\r\n]+/g, " ");
}

export function generateDocumentation(input: CrystalReport, warnings: Array<{ code: string; message: string }> = []): string {
  const report = redactSecrets(input);
  const lines = [`# ${cell(report.metadata.title || report.fileName)}`, "", "Generated from extracted Crystal metadata. Missing information is not evidence of absence.", ""];
  for (const { scope, report: current } of reportScopes(report)) {
    lines.push("| Metadata | Value |", "| --- | --- |");
    for (const [key, value] of Object.entries(current.metadata ?? {})) if (value !== null && typeof value !== "object") lines.push(`| ${cell(key)} | ${cell(value)} |`);
    lines.push("");
    lines.push(`## ${cell(scope)}`, "", `Saved data: ${current.metadata?.savedData === undefined ? "unknown" : current.metadata.savedData ? "present" : "absent"}. Saved rows are not included.`, "", "### Data sources", "", "| Name | Type | Tables |", "| --- | --- | --- |");
    for (const source of current.dataSources ?? []) lines.push(`| ${cell(source.name)} | ${cell(source.type)} | ${cell(source.tables.map((table) => table.alias ?? table.name).join(", "))} |`);
    for (const source of current.dataSources ?? []) {
      if (source.procedureName) lines.push("", `Stored procedure: ${cell(source.procedureName)}. Its database-resident body is not embedded SQL.`, "");
      if (source.commandText) {
        const fence = "`".repeat(Math.max(3, ...[...source.commandText.matchAll(/`+/g)].map((match) => match[0].length + 1)));
        lines.push("", `${fence}sql`, source.commandText, fence, "");
      }
      for (const table of source.tables) {
        lines.push("", `Table ${cell(table.alias ?? table.name)}: ${cell(table.fields.map((field) => `${field.name} (${field.type})`).join(", ")) || "fields unavailable"}.`, "");
      }
    }
    lines.push("", "### Parameters", "", "| Name | Type | Prompt | Multiple | Optional |", "| --- | --- | --- | --- | --- |");
    for (const parameter of current.parameters ?? []) lines.push(`| ${cell(parameter.name)} | ${cell(parameter.type)} | ${cell(parameter.prompt)} | ${parameter.allowMultiple} | ${parameter.isOptional} |`);
    lines.push("", "### Formulas", "");
    for (const formula of current.formulas ?? []) {
      lines.push(`#### ${cell(formula.name)}`, "", `Dependencies: ${cell(formula.dependencies.join(", ")) || "none extracted"}`, "");
      const body = formula.syntax ?? "Syntax unavailable";
      const fence = "`".repeat(Math.max(3, ...[...body.matchAll(/`+/g)].map((match) => match[0].length + 1)));
      lines.push(fence, body, fence, "");
    }
    lines.push("### Layout", "", "| Section | Objects | Suppressed |", "| --- | --- | --- |");
    for (const section of current.sections ?? []) lines.push(`| ${cell(section.name)} | ${section.objects.length} | ${section.suppress} |`);
    lines.push("", "### Grouping, sorting and selection", "");
    for (const group of current.groups ?? []) lines.push(`- Group ${cell(group.name)}: ${cell(group.field)} (condition ${group.condition}).`);
    for (const sort of current.sorts ?? []) lines.push(`- Sort ${cell(sort.field)}: ${cell(sort.direction)} (${cell(sort.type)}).`);
    for (const [kind, expression] of Object.entries(current.selection ?? {})) if (expression) lines.push(`- ${cell(kind)} selection: ${cell(expression)}`);
    if (!current.groups || !current.sorts || !current.selection) lines.push("Some definitions are unavailable from this worker; empty output must not be interpreted as no grouping or selection.");
    lines.push("", "### Running totals", "", "| Name | Field | Operation | Reset |", "| --- | --- | --- | --- |");
    for (const total of current.runningTotals ?? []) lines.push(`| ${cell(total.name)} | ${cell(total.field)} | ${cell(total.type)} | ${cell(total.reset)} |`);
    lines.push("");
  }
  const graph = analyzeDependencies(report);
  lines.push("## Dependencies", "", `${graph.nodes.length} nodes; ${graph.edges.length} edges. Edges point from consumers to dependencies.`, "", "| Consumer | Relation | Dependency |", "| --- | --- | --- |");
  for (const edge of graph.edges) lines.push(`| ${cell(edge.from)} | ${cell(edge.relation)} | ${cell(edge.to)} |`);
  lines.push("", "## Extraction warnings", "");
  if (warnings.length === 0) lines.push("No warnings returned; this does not establish complete SDK coverage.");
  else for (const warning of warnings) lines.push(`- ${cell(warning.code)}: ${cell(warning.message)}`);
  return `${lines.join("\n")}\n`;
}
