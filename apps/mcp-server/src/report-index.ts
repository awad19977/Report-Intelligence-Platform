import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { CrystalReportSchema, redactSecrets, type CrystalReport, type CrystalWorkerResult } from "@report-intelligence/crystal-client";
import { z } from "zod";

const Entry = z.object({ hash: z.string(), data: CrystalReportSchema, warnings: z.array(z.object({ code: z.string(), message: z.string(), path: z.string().optional() })) });
const Cache = z.object({ version: z.literal(1), fingerprint: z.string(), entries: z.record(Entry) });
type Indexed = z.infer<typeof Entry>;

/** Persistent redacted snapshots; content hashes avoid stale hits after timestamp-preserving changes. */
export class ReportIndex {
  private entries = new Map<string, Indexed>();
  private loaded?: Promise<void>;
  private saving: Promise<void> = Promise.resolve();
  constructor(private readonly cachePath: string | undefined, private readonly fingerprint: string) {}

  private async load() {
    if (!this.loaded) this.loaded = (async () => {
      if (!this.cachePath) return;
      try {
        if ((await stat(this.cachePath)).size > 32 * 1024 * 1024) return;
        const parsed = Cache.parse(JSON.parse(await readFile(this.cachePath, "utf8")));
        if (parsed.fingerprint === this.fingerprint) this.entries = new Map(Object.entries(parsed.entries));
      } catch { /* Missing, corrupt, or obsolete cache is rebuilt from authoritative files. */ }
    })();
    await this.loaded;
  }

  async get(filePath: string, read: () => Promise<CrystalWorkerResult<CrystalReport>>) {
    await this.load();
    const digest = async () => createHash("sha256").update(await readFile(filePath)).digest("hex");
    const hash = await digest();
    const existing = this.entries.get(filePath);
    if (existing?.hash === hash) return { data: existing.data, warnings: existing.warnings, cacheHit: true, sha256: hash };
    const result = await read();
    if (await digest() !== hash) throw new Error("Report changed during indexing");
    this.entries.set(filePath, { hash, data: redactSecrets(result.data), warnings: redactSecrets(result.warnings) });
    while (this.entries.size > 100 || Buffer.byteLength(JSON.stringify(Object.fromEntries(this.entries))) > 30 * 1024 * 1024) {
      this.entries.delete(this.entries.keys().next().value!);
    }
    await this.persist();
    return { data: redactSecrets(result.data), warnings: redactSecrets(result.warnings), cacheHit: false, sha256: hash };
  }

  private async persist() {
    if (this.cachePath) {
      this.saving = this.saving.catch(() => {}).then(async () => {
        const temporary = `${this.cachePath}.${randomUUID()}.tmp`;
        try {
          await mkdir(path.dirname(this.cachePath!), { recursive: true });
          await writeFile(temporary, JSON.stringify({ version: 1, fingerprint: this.fingerprint, entries: Object.fromEntries(this.entries) }), { mode: 0o600 });
          await rename(temporary, this.cachePath!);
        } finally { await rm(temporary, { force: true }); }
      });
      await this.saving;
    }
  }

  async prune(active: Set<string>) {
    await this.load();
    let changed = false;
    for (const file of this.entries.keys()) if (!active.has(file)) { this.entries.delete(file); changed = true; }
    if (changed) await this.persist();
  }
}

export async function discoverReports(roots: string[], limit: number, maxEntries = 50_000) {
  const files: string[] = [];
  const failures: Array<{ path: string; code: string }> = [];
  const directories = [...roots].sort();
  const visited = new Set<string>();
  let inspected = 0;
  let truncated = false;
  for (let index = 0; index < directories.length; index++) {
    const directory = directories[index]!;
    if (visited.has(directory)) continue;
    visited.add(directory);
    let entries;
    try { entries = await readdir(directory, { withFileTypes: true }); }
    catch { failures.push({ path: directory, code: "DIRECTORY_UNREADABLE" }); continue; }
    entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const entry of entries) {
      if (++inspected > maxEntries) { truncated = true; break; }
      if (entry.isSymbolicLink()) continue;
      const candidate = path.join(directory, entry.name);
      if (entry.isDirectory()) directories.push(candidate);
      else if (entry.isFile() && path.extname(entry.name).toLowerCase() === ".rpt") {
        if (files.length === limit) { truncated = true; break; }
        files.push(candidate);
      }
    }
    if (truncated) break;
  }
  return { files: [...new Set(files)].sort(), failures, truncated };
}
