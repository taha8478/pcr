/* scripts/serve.mjs — a tiny static file server (no dependencies).
   usage:  node scripts/serve.mjs            serve the source tree      http://localhost:8080/
           node scripts/serve.mjs dist       serve the production build
           node scripts/serve.mjs --lan      also reachable from other devices on your network (phone, tablet)
           PORT=3000 node scripts/serve.mjs  choose another port */
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

export function startServer(root, port = 0, host = "127.0.0.1") {
  const base = path.resolve(root);
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.join(base, rel);
    if (!file.startsWith(base)) {
      res.writeHead(403).end("forbidden");
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404, { "content-type": "text/plain" }).end("not found");
        return;
      }
      res.writeHead(200, {
        "content-type": MIME[path.extname(file)] || "application/octet-stream",
        "cache-control": "no-cache",
      });
      res.end(data);
    });
  });
  return new Promise(resolve => server.listen(port, host, () => resolve(server)));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const lan = args.includes("--lan") || process.env.HOST === "0.0.0.0";
  const dirArg = args.find(a => !a.startsWith("--"));
  const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const dir = dirArg ? path.resolve(projectRoot, dirArg) : projectRoot;
  if (!fs.existsSync(dir)) {
    console.error(`folder not found: ${dir}  (run "npm run build" first for dist)`);
    process.exit(1);
  }
  const server = await startServer(dir, Number(process.env.PORT) || 8080, lan ? "0.0.0.0" : "127.0.0.1");
  const port = server.address().port;
  console.log(`serving ${dir}\n→ http://localhost:${port}/`);
  if (lan) {
    const ips = Object.values(os.networkInterfaces())
      .flat()
      .filter(i => i && i.family === "IPv4" && !i.internal)
      .map(i => i.address);
    for (const ip of ips) console.log(`→ http://${ip}:${port}/   (from a phone on the same network)`);
    console.log(
      "note: over plain http the microphone, clipboard and install-as-app are blocked on other devices — use https for those."
    );
  }
}
