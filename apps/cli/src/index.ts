#!/usr/bin/env node
import { program, Option } from "commander";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { installCodingAgent } from "./agent-install.js";

const entry = () => fileURLToPath(import.meta.resolve("@report-intelligence/mcp-server"));
async function runServer(args: string[]): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [entry(), ...args], { stdio: "inherit", windowsHide: true });
    child.once("error", reject);
    child.once("exit", (code, signal) => { process.exitCode = signal ? 1 : code ?? 1; resolve(); });
  });
}
async function call(name: string, args: Record<string, unknown>) {
  const client = new Client({ name: "rip-cli", version: "0.1.2" });
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [entry()], stderr: "inherit",
      env: Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)),
    }));
    const result = CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
    const first = result.content[0];
    if (first?.type !== "text") throw new Error("Expected a text MCP result");
    if (result.isError) {
      const failure = JSON.parse(first.text) as { error?: { code?: string; message?: string } };
      throw new Error(`${failure.error?.code ?? "TOOL_FAILED"}: ${failure.error?.message ?? "Tool failed"}`);
    }
    for (const warning of result.content.slice(1)) if (warning.type === "text") process.stderr.write(`${warning.text}\n`);
    return JSON.parse(first.text) as Record<string, unknown>;
  } finally { await client.close(); }
}
const print = (value: unknown) => process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
program.name("rip").description("Crystal Reports inspection, analysis, documentation and search").version("0.1.2")
  .option("--config <path>", "JSON configuration file")
  .option("--worker <path>", "Explicit local worker executable")
  .option("--reports <directory>", "Allowed report root")
  .hook("preAction", () => {
    const options = program.opts();
    if (options["config"]) process.env["RIP_CONFIG_PATH"] = String(options["config"]);
    if (options["worker"]) process.env["CRYSTAL_WORKER_PATH"] = String(options["worker"]);
    if (options["reports"]) process.env["RIP_ALLOWED_REPORT_ROOTS"] = String(options["reports"]);
  });
program.command("doctor").description("Check local runtime or configured remote MCP")
  .option("--report <path>", "Report to inspect on the worker host").option("--json", "JSON diagnostics")
  .action(async (options) => runServer(["doctor", ...(options.report ? ["--report", String(options.report)] : []), ...(options.json ? ["--json"] : [])]));
program.command("agents").description("Configure a coding agent").command("install <agent>")
  .option("--reports <directory>", "Report root", process.cwd())
  .action(async (agent: string, options: { reports: string }) => { process.stdout.write(`Configured ${agent}: ${await installCodingAgent(agent, options.reports)}\n`); });
program.command("mcp").description("Start the local MCP server or remote stdio proxy").action(async () => runServer([]));
program.command("serve").description("Host authenticated MCP over HTTPS on the Windows worker machine").action(async () => runServer(["serve"]));
program.command("read <filePath>").description("Read validated report structure")
  .addOption(new Option("-f, --format <format>", "Output format").choices(["json", "markdown"]).default("json"))
  .option("--include-saved-data", "Request saved-data extraction (runtime may report unsupported)")
  .option("--no-formatting", "Omit formatting").option("--no-subreports", "Omit subreports")
  .action(async (filePath: string, options) => {
    if (options.format === "markdown") { const result = await call("generate_documentation", { filePath }); process.stdout.write(String(result["content"])); }
    else print(await call("read_report", { filePath, includeSavedData: !!options.includeSavedData, includeFormatting: options.formatting, includeSubreports: options.subreports }));
  });
for (const [command, tool] of [["formulas", "read_formulas"], ["parameters", "read_parameters"], ["sql", "extract_sql"], ["dependencies", "analyze_dependencies"], ["integrity", "check_integrity"]]) {
  program.command(`${command} <filePath>`).description(`Run ${tool}`).action(async (filePath: string) => { print(await call(tool!, { filePath })); });
}
program.command("search <query>").description("Search allowed report directories using the incremental index")
  .requiredOption("-p, --paths <paths...>", "Directories on the worker host")
  .addOption(new Option("-t, --type <type>", "Search kind").choices(["all", "formula", "field", "parameter", "sql", "text", "object", "metadata", "table", "runningTotal", "customFunction"]).default("all"))
  .option("-c, --case-sensitive", "Case-sensitive search").option("-r, --regex", "Reserved; regex is unsupported")
  .action(async (query: string, options) => {
    if (options.regex) throw new Error("UNSUPPORTED_FEATURE: use literal search; regular expressions are not enabled");
    print(await call("search_reports", { query, roots: options.paths, kind: options.type, caseSensitive: !!options.caseSensitive }));
  });
program.command("document <filePath>").description("Generate Markdown documentation")
  .addOption(new Option("-f, --format <format>", "Output format").choices(["markdown"]).default("markdown"))
  .option("--output <path>", "Write to a new local file")
  .action(async (filePath: string, options) => {
    const result = await call("generate_documentation", { filePath });
    const markdown = String(result["content"]);
    if (options.output) await writeFile(String(options.output), markdown, { flag: "wx" });
    else process.stdout.write(markdown);
  });
program.command("validate <filePath>").description("Validate extracted structure, without compiling or querying")
  .action(async (filePath: string) => { const result = await call("validate_report", { filePath }); print(result); if (!result["valid"]) process.exitCode = 2; });
program.command("export <filePath> <outputPath>").description("Reserved for runtime export (outside v1)")
  .option("-f, --format <format>", "Export format")
  .action(() => { throw new Error("UNSUPPORTED_FEATURE: runtime export is outside the v1 read-only feature set"); });
program.parseAsync(process.argv).catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "CLI failed"}\n`);
  process.exitCode = 1;
});
