// Static server for the mock-ups (.claude/launch.json, "mockup"): node tools/serve-mockups.mjs <root> <port>
import http from "node:http"; import fs from "node:fs"; import path from "node:path";

const [dir = ".", port = 4517] = process.argv.slice(2);
const root = path.resolve(dir);
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".woff2": "font/woff2", ".ttf": "font/ttf", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json" };
http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(root + path.sep) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": types[path.extname(p)] ?? "application/octet-stream" }); fs.createReadStream(p).pipe(res);
}).listen(Number(port), "127.0.0.1", () => console.log("serving", root, port));
