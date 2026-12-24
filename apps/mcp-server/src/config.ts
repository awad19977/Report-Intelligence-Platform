import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

const Config = z.object({
  workerPath: z.string().optional(), workerArgs: z.array(z.string()).optional(),
  allowedReportRoots: z.array(z.string()).min(1).optional(), maxReportBytes: z.number().int().positive().optional(),
  indexPath: z.string().optional(), remoteUrl: z.string().optional(), tokenFile: z.string().optional(),
  tlsCertFile: z.string().optional(), tlsKeyFile: z.string().optional(),
  remoteHost: z.string().optional(), remotePort: z.number().int().min(0).max(65535).optional(),
  allowedHosts: z.array(z.string()).optional(), allowedOrigins: z.array(z.string()).optional(),
  enableReportEditing: z.boolean().optional(), allowedWriteRoots: z.array(z.string()).min(1).optional(), editJournalRoot: z.string().optional(),
}).strict();
const keys = { enableReportEditing: "RIP_ENABLE_REPORT_EDITING", allowedWriteRoots: "RIP_ALLOWED_WRITE_ROOTS", editJournalRoot: "RIP_EDIT_JOURNAL_ROOT", workerPath: "CRYSTAL_WORKER_PATH", workerArgs: "CRYSTAL_WORKER_ARGS", allowedReportRoots: "RIP_ALLOWED_REPORT_ROOTS", maxReportBytes: "RIP_MAX_REPORT_BYTES", indexPath: "RIP_INDEX_PATH", remoteUrl: "RIP_REMOTE_URL", tokenFile: "RIP_REMOTE_TOKEN_FILE", tlsCertFile: "RIP_TLS_CERT_FILE", tlsKeyFile: "RIP_TLS_KEY_FILE", remoteHost: "RIP_REMOTE_HOST", remotePort: "RIP_REMOTE_PORT", allowedHosts: "RIP_REMOTE_ALLOWED_HOSTS", allowedOrigins: "RIP_REMOTE_ALLOWED_ORIGINS" } as const;

/** Defaults < JSON config < environment. CLI overrides are passed as environment by rip. */
export async function loadConfiguration() {
  const configPath = path.resolve(process.env["RIP_CONFIG_PATH"] ?? "rip.config.json");
  let raw: string;
  try { raw = await readFile(configPath, "utf8"); }
  catch (error) {
    if (!process.env["RIP_CONFIG_PATH"] && (error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw new Error("Could not read RIP_CONFIG_PATH");
  }
  let config: z.infer<typeof Config>;
  try { config = Config.parse(JSON.parse(raw)); }
  catch { throw new Error("Invalid RIP configuration; check supported keys and types"); }
  for (const key of Object.keys(keys) as Array<keyof typeof keys>) {
    const value = config[key];
    if (value === undefined || process.env[keys[key]] !== undefined) continue;
    const paths = ["workerPath", "indexPath", "tokenFile", "tlsCertFile", "tlsKeyFile", "editJournalRoot"];
    if (paths.includes(key) && typeof value === "string" && value !== "off") {
      process.env[keys[key]] = path.resolve(path.dirname(configPath), value);
      continue;
    }
    process.env[keys[key]] = (key === "allowedReportRoots" || key === "allowedWriteRoots") && Array.isArray(value) ? value.map((root) => path.resolve(path.dirname(configPath), root)).join(path.delimiter)
      : key === "workerArgs" ? JSON.stringify(value)
      : Array.isArray(value) ? value.join(key === "allowedReportRoots" ? path.delimiter : ",") : String(value);
  }
}
