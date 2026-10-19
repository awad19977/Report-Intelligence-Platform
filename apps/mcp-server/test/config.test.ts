import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { loadConfiguration } from "../src/config.js";

it("resolves JSON paths relative to the config and preserves environment/CLI overrides", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "rip-config-"));
  const previous = { ...process.env };
  try {
    const file = path.join(root, "settings.json");
    await writeFile(file, JSON.stringify({ tokenFile: "token.txt", allowedReportRoots: ["reports"], remotePort: 9443 }));
    process.env["RIP_CONFIG_PATH"] = file;
    delete process.env["RIP_REMOTE_TOKEN_FILE"];
    delete process.env["RIP_ALLOWED_REPORT_ROOTS"];
    process.env["RIP_REMOTE_PORT"] = "12345";
    await loadConfiguration();
    expect(process.env["RIP_REMOTE_TOKEN_FILE"]).toBe(path.join(root, "token.txt"));
    expect(process.env["RIP_ALLOWED_REPORT_ROOTS"]).toBe(path.join(root, "reports"));
    expect(process.env["RIP_REMOTE_PORT"]).toBe("12345");
    await writeFile(file, JSON.stringify({ unknownOption: true }));
    await expect(loadConfiguration()).rejects.toThrow("Invalid RIP configuration");
  } finally { process.env = previous; await rm(root, { recursive: true, force: true }); }
});
