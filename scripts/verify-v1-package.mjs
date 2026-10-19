import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { copyFile, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import path from "node:path";

if (process.platform !== "win32") throw new Error("Real worker consumer verification requires Windows");
const run = promisify(execFile);
const npm = process.env.npm_execpath ?? path.join(path.dirname(process.execPath), "node_modules/npm/bin/npm-cli.js");
const root = process.cwd();
await mkdir("test-results", { recursive: true });
const temporary = await mkdtemp(path.resolve("test-results/v1-consumer-"));
const consumer = path.join(temporary, "consumer");
await mkdir(consumer);
await writeFile(path.join(consumer, "package.json"), JSON.stringify({ private: true, type: "module" }));
const locations = ["packages/core", "packages/crystal-client", "packages/plugin-api", "packages/grpc-transport", "packages/sdk", "apps/mcp-server", "apps/cli", "distributions/crystal-worker-community-win32-x64"];
const tarballs = [];
await run(process.execPath, ["distributions/crystal-worker-community-win32-x64/verify-package.cjs"], { cwd: root });
for (const location of locations) {
  const result = await run(process.execPath, [npm, "pack", "--json", "--ignore-scripts", "--pack-destination", temporary], { cwd: path.resolve(location), maxBuffer: 2 * 1024 * 1024 });
  const [manifest] = JSON.parse(result.stdout);
  for (const file of manifest.files) {
    assert.ok(!file.path.endsWith(".rpt"), "Private reports must not enter npm packages");
    assert.ok(!file.path.toLowerCase().includes("crystaldecisions."), "SAP assemblies must not enter npm packages");
    assert.ok(!file.path.includes("Program.cs"), "Private adapter source must not enter npm packages");
  }
  tarballs.push(path.join(temporary, manifest.filename));
}
await run(process.execPath, [npm, "install", "--ignore-scripts", "--no-fund", "--no-audit", "--workspaces=false", ...tarballs], { cwd: consumer, maxBuffer: 2 * 1024 * 1024 });
const reports = path.join(consumer, "reports");
await mkdir(reports);
const report = path.join(reports, "local-copy.rpt");
await copyFile(path.resolve(process.env.CRYSTAL_TEST_REPORT ?? "Orders10k.rpt"), report);
const env = { ...process.env };
for (const key of Object.keys(env)) if (/^(RIP_|CRYSTAL_)/.test(key)) delete env[key];
env.RIP_ALLOWED_REPORT_ROOTS = reports;
env.RIP_INDEX_PATH = path.join(consumer, "index.json");
env.LOG_LEVEL = "error";
const cli = path.join(consumer, "node_modules/@report-intelligence/cli/dist/index.js");
const doctor = JSON.parse((await run(process.execPath, [cli, "doctor", "--report", report, "--json"], { cwd: consumer, env })).stdout);
assert.equal(doctor.ok, true);
assert.ok(doctor.checks.find((check) => check.name === "Worker").detail.includes(consumer));
const read = JSON.parse((await run(process.execPath, [cli, "read", report], { cwd: consumer, env, maxBuffer: 16 * 1024 * 1024 })).stdout);
assert.equal(read.format, "crystal");
assert.ok(Array.isArray(read.groups));
const document = (await run(process.execPath, [cli, "document", report], { cwd: consumer, env, maxBuffer: 16 * 1024 * 1024 })).stdout;
assert.ok(document.startsWith("# "));
await run(process.execPath, [cli, "search", "a", "--paths", reports], { cwd: consumer, env });
const search = JSON.parse((await run(process.execPath, [cli, "search", "a", "--paths", reports], { cwd: consumer, env })).stdout);
assert.equal(search.cacheHits, 1);
await run(process.execPath, [npm, "audit", "--omit=dev", "--audit-level=high"], { cwd: consumer });
const evidence = { packagesPacked: locations.length, privateSourceAndReportsExcluded: true, freshConsumerInstallPassed: true, automaticNpmWorkerDiscoveryPassed: true, realExtractionAndDocumentationPassed: true, persistentIndexCachePassed: true, productionAuditPassed: true };
await writeFile(path.join(temporary, "evidence.json"), `${JSON.stringify(evidence, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ ...evidence, evidenceDirectory: temporary }, null, 2)}\n`);
