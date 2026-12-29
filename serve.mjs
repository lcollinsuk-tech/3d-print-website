// Local preview server for ./dist. Usage: node serve.mjs  then open http://localhost:4173
// It answers this computer only, and serves nothing outside ./dist.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), "dist");
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".xml": "application/xml", ".txt": "text/plain", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".stl": "model/stl" };
const port = Number(process.env.PORT) || 4173;

http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch (e) { res.writeHead(400); return res.end(); }
  if (p.endsWith("/")) p += "index.html";
  let file = path.join(dist, p);
  if (file !== dist && !file.startsWith(dist + path.sep)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { file = path.join(dist, "404.html"); res.statusCode = 404; }
  if (!fs.existsSync(file)) { res.setHeader("Content-Type", "text/plain; charset=utf-8"); return res.end("Nothing here yet. Run: node build.mjs"); }
  res.setHeader("Content-Type", types[path.extname(file)] || "application/octet-stream");
  fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
}).listen(port, "127.0.0.1", () => console.log(`Preview at http://localhost:${port}`));
