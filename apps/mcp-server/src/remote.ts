import { timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer as createHttpsServer } from "node:https";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { Server as McpServer } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

async function tokenFromFile(): Promise<string> {
  const file = process.env["RIP_REMOTE_TOKEN_FILE"];
  if (!file) throw new Error("RIP_REMOTE_TOKEN_FILE is required for remote MCP");
  const token = (await readFile(file, "utf8")).trim();
  if (token.length < 32 || /\s/.test(token)) throw new Error("Remote token must contain at least 32 non-whitespace characters");
  return token;
}

/** Standard MCP Streamable HTTP, TLS-only, bearer authenticated before parsing any request. */
export async function serveRemote(factory: () => Server) {
  const token = Buffer.from(`Bearer ${await tokenFromFile()}`);
  const certFile = process.env["RIP_TLS_CERT_FILE"];
  const keyFile = process.env["RIP_TLS_KEY_FILE"];
  if (!certFile || !keyFile) throw new Error("RIP_TLS_CERT_FILE and RIP_TLS_KEY_FILE are required");
  const host = process.env["RIP_REMOTE_HOST"] ?? "127.0.0.1";
  const port = Number(process.env["RIP_REMOTE_PORT"] ?? "9443");
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid remote port");
  const allowedHosts = (process.env["RIP_REMOTE_ALLOWED_HOSTS"] ?? (host === "0.0.0.0" || host === "::" ? "localhost" : host)).split(",");
  const origins = (process.env["RIP_REMOTE_ALLOWED_ORIGINS"] ?? "").split(",").filter(Boolean);
  let active = 0;
  const sessions = new Set<Server>();
  const server = createHttpsServer({ cert: await readFile(certFile), key: await readFile(keyFile), minVersion: "TLSv1.2" }, (req, res) => {
    void (async () => {
      res.setHeader("Cache-Control", "no-store");
      const auth = Buffer.from(req.headers.authorization ?? "");
      if (auth.length !== token.length || !timingSafeEqual(auth, token)) { res.writeHead(401).end(); return; }
      let hostname: string;
      try { hostname = new URL(`https://${req.headers.host}`).hostname; }
      catch { res.writeHead(400).end(); return; }
      if (!allowedHosts.includes(hostname) || (req.headers.origin && !origins.includes(req.headers.origin))) { res.writeHead(403).end(); return; }
      if (req.url !== "/mcp") { res.writeHead(404).end(); return; }
      if (req.method !== "POST") { res.writeHead(405, { Allow: "POST" }).end(); return; }
      if (!req.headers["content-type"]?.startsWith("application/json")) { res.writeHead(415).end(); return; }
      if (active >= 8) { res.writeHead(429, { "Retry-After": "1" }).end(); return; }
      active++;
      let mcp: Server | undefined;
      try {
        const chunks: Buffer[] = [];
        let bytes = 0;
        for await (const chunk of req) {
          const buffer = Buffer.from(chunk);
          bytes += buffer.length;
          if (bytes > 1024 * 1024) { res.writeHead(413).end(); return; }
          chunks.push(buffer);
        }
        let body: unknown;
        try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
        catch { res.writeHead(400).end(); return; }
        mcp = factory();
        sessions.add(mcp);
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
        await mcp.connect(transport);
        await transport.handleRequest(req, res, body);
      } finally {
        active--;
        if (mcp) { sessions.delete(mcp); await mcp.close(); }
      }
    })().catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); });
  });
  server.requestTimeout = 70_000;
  server.headersTimeout = 10_000;
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(port, host, () => { server.off("error", reject); resolve(); }); });
  const stop = () => { server.close(); server.closeIdleConnections(); for (const mcp of sessions) void mcp.close(); };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  process.stderr.write(`Remote MCP listening on HTTPS port ${(server.address() as { port: number }).port}\n`);
  return server;
}

export async function connectRemote(urlString: string) {
  const url = new URL(urlString);
  if (url.protocol !== "https:" || url.username || url.password || url.hash || url.search) throw new Error("RIP_REMOTE_URL must be an HTTPS MCP endpoint without credentials, query, or fragment");
  const token = await tokenFromFile();
  const client = new Client({ name: "rip-remote-proxy", version: "0.1.2" });
  await client.connect(new StreamableHTTPClientTransport(url, {
    requestInit: { headers: { Authorization: `Bearer ${token}` }, redirect: "error" },
  }));
  return client;
}

export async function proxyRemote(urlString: string) {
  const client = await connectRemote(urlString);
  const server = new McpServer({ name: "report-intelligence-platform", version: "0.1.2" }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, () => client.listTools());
  server.setRequestHandler(CallToolRequestSchema, (request) => client.callTool(request.params));
  await server.connect(new StdioServerTransport());
  const stop = async () => { await client.close(); await server.close(); };
  process.once("SIGINT", () => void stop());
  process.once("SIGTERM", () => void stop());
  process.stdin.once("end", () => void stop());
}
