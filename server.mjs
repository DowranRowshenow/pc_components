import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon"
};

function send(res, status, body, contentType = "text/plain; charset=utf-8") {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body, "utf8");
  res.writeHead(status, {
    "Content-Type": contentType,
    "Content-Length": buf.length,
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Requested-With",
    "Cache-Control": "no-store"
  });
  res.end(buf);
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, "");

  const reqUrl = new URL(req.url, `http://127.0.0.1:${PORT}`);

  if (reqUrl.pathname === "/api/health") {
    return send(res, 200, JSON.stringify({ ok: true, port: PORT }), MIME[".json"]);
  }

  if (reqUrl.pathname === "/__shutdown__") {
    send(res, 200, JSON.stringify({ bye: true }), MIME[".json"]);
    setTimeout(() => server.close(() => process.exit(0)), 50);
    return;
  }

  if (reqUrl.pathname === "/api/config") {
    return send(res, 200, JSON.stringify({ relayPort: PORT }), MIME[".json"]);
  }

  if (reqUrl.pathname === "/api/proxy") {
    const target = reqUrl.searchParams.get("url");
    if (!target || !/^https?:\/\//i.test(target)) {
      return send(res, 400, JSON.stringify({ error: "Missing or invalid ?url=" }), MIME[".json"]);
    }
    try {
      const upstream = await fetch(target, {
        signal: AbortSignal.timeout(25000),
        redirect: "follow",
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
          "Accept-Language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7",
          "Accept-Encoding": "identity"
        }
      });
      const text = await upstream.text();
      const ct = upstream.headers.get("content-type") || "text/html; charset=utf-8";
      return send(res, upstream.status, text, ct);
    } catch (err) {
      return send(res, 502, JSON.stringify({ error: err.message }), MIME[".json"]);
    }
  }

  const safePath = path.normalize(reqUrl.pathname === "/" ? "/index.html" : reqUrl.pathname);
  const filePath = path.join(__dirname, safePath);
  if (!filePath.startsWith(__dirname + path.sep) && filePath !== path.join(__dirname, "index.html")) {
    return send(res, 403, "Forbidden");
  }

  fs.readFile(filePath, (err, data) => {
    if (err) return send(res, 404, "Not found");
    const ext = path.extname(filePath).toLowerCase();
    send(res, 200, data, MIME[ext] || "application/octet-stream");
  });
});

server.on("error", async (err) => {
  if (err.code === "EADDRINUSE") {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/api/health`, { signal: AbortSignal.timeout(1000) });
      if (r.ok) {
        console.log(`✓ PC Components Ranker server is already running at http://localhost:${PORT}`);
        process.exit(0);
      }
    } catch {
      // Occupied by non-app process
    }
    console.error(`Error: Port ${PORT} is already in use by another process.`);
    process.exit(1);
  }
  console.error(err);
  process.exit(1);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`\n⚡ PC Components Ranker — http://localhost:${PORT}\n`);
  console.log(`   Proxy:  http://localhost:${PORT}/api/proxy?url=<encoded-url>\n`);
});
