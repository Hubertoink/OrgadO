import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { agentHandler } from "./agent.mjs";

const files = new Map([
  ["/", ["OrgadO.html", "text/html; charset=utf-8"]],
  ["/manifest.webmanifest", ["public/manifest.webmanifest", "application/manifest+json"]],
  ["/sw.js", ["public/sw.js", "text/javascript"]],
  ["/icon-192.png", ["public/icon-192.png", "image/png"]],
  ["/icon-512.png", ["public/icon-512.png", "image/png"]],
  ["/favicon.ico", ["public/icon-192.png", "image/png"]],
]);

export function appServer(request) {
  const agent = agentHandler(request);
  const server = createServer(async (req, res) => {
    if (req.url.startsWith("/api/")) return agent.handle(req, res);
    const asset = files.get(req.url.split("?")[0]);
    if (!asset || !["GET", "HEAD"].includes(req.method)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const body = await readFile(new URL("../" + asset[0], import.meta.url));
      res.writeHead(200, {
        "Content-Type": asset[1],
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
      });
      res.end(body);
    } catch {
      res.writeHead(500).end("Datei nicht verfügbar. Bitte npm run build ausführen.");
    }
  });
  server.agent = agent;
  server.once("close", agent.close);
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = appServer();
  server.listen(4178, "127.0.0.1", () => console.log("OrgadO läuft auf http://127.0.0.1:4178/"));
}
