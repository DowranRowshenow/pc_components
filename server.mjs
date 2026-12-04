import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import {
  fetchGeekbenchProcessors,
  clearGeekbenchCache
} from "./src/bridges/benchmarks/cpu/geekbench.js";
import {
  fetchTechCitySpec,
  fetchTechCitySpecsBatch,
  clearTechCitySpecsCache
} from "./src/bridges/benchmarks/techcity-specs.js";
import {
  fetchMbDbSpec,
  fetchMbDbSpecsBatch,
  clearMbDbSpecsCache
} from "./src/bridges/benchmarks/mbdb-specs.js";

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
    "Access-Control-Allow-Methods": "GET, POST, DELETE, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Requested-With, Next-Action, Accept",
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

  if (reqUrl.pathname === "/api/specs") {
    const rawCat = reqUrl.searchParams.get("category");
    const category = rawCat === "cpu" ? "cpu" : rawCat === "mb" ? "mb" : "gpu";
    if (req.method === "DELETE") {
      if (rawCat === "mb") {
        await clearMbDbSpecsCache();
      } else if (rawCat === "cpu" || rawCat === "gpu") {
        await clearTechCitySpecsCache(rawCat);
      } else {
        await Promise.all([clearTechCitySpecsCache(null), clearMbDbSpecsCache()]);
      }
      return send(res, 200, JSON.stringify({ ok: true, cleared: true }), MIME[".json"]);
    }
    const name = reqUrl.searchParams.get("name") || "";
    const url = reqUrl.searchParams.get("url") || null;
    if (!name) return send(res, 400, JSON.stringify({ error: "Missing ?name=" }), MIME[".json"]);
    const spec = category === "mb"
      ? await fetchMbDbSpec(name, url)
      : await fetchTechCitySpec(category, name, url);
    return send(res, 200, JSON.stringify({ ok: Boolean(spec), data: spec }), MIME[".json"]);
  }

  if (reqUrl.pathname === "/api/specs/batch" && req.method === "POST") {
    try {
      const chunks = [];
      let total = 0;
      for await (const chunk of req) {
        total += chunk.length;
        if (total > 1024 * 1024) return send(res, 413, JSON.stringify({ error: "Payload too large" }), MIME[".json"]);
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      const rawCat = body.category;
      const category = rawCat === "cpu" ? "cpu" : rawCat === "mb" ? "mb" : "gpu";
      const items = Array.isArray(body.items) ? body.items : [];
      const data = category === "mb"
        ? await fetchMbDbSpecsBatch(items)
        : await fetchTechCitySpecsBatch(category, items);
      return send(res, 200, JSON.stringify({ ok: true, data }), MIME[".json"]);
    } catch (err) {
      return send(res, 400, JSON.stringify({ error: err?.message || "Invalid request" }), MIME[".json"]);
    }
  }

  if (reqUrl.pathname === "/api/benchmarks/cpu/geekbench") {
    if (req.method === "DELETE") {
      await clearGeekbenchCache();
      return send(res, 200, JSON.stringify({ ok: true, cleared: true }), MIME[".json"]);
    }
    try {
      const forceParam = reqUrl.searchParams.get("force") || reqUrl.searchParams.get("refresh");
      const forceRefresh = forceParam === "1" || forceParam === "true";
      const result = await fetchGeekbenchProcessors({ forceRefresh });
      return send(res, 200, JSON.stringify(result), MIME[".json"]);
    } catch (err) {
      return send(res, 502, JSON.stringify({ error: err?.message || "Geekbench fetch failed" }), MIME[".json"]);
    }
  }

  if (reqUrl.pathname === "/api/proxy") {
    const target = reqUrl.searchParams.get("url");
    if (!target || !/^https?:\/\//i.test(target)) {
      return send(res, 400, JSON.stringify({ error: "Missing or invalid ?url=" }), MIME[".json"]);
    }
    try {
      const targetUrlObj = new URL(target);
      const reqHeaders = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36",
        "Accept": req.headers["accept"] || "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7",
        "Accept-Encoding": "identity",
        "Referer": `${targetUrlObj.origin}/`
      };
      if (req.headers["next-action"]) reqHeaders["Next-Action"] = String(req.headers["next-action"]);

      let reqBody;
      if (req.method === "POST") {
        const chunks = [];
        let total = 0;
        for await (const chunk of req) {
          total += chunk.length;
          if (total > 1024 * 1024) return send(res, 413, JSON.stringify({ error: "Payload too large" }), MIME[".json"]);
          chunks.push(chunk);
        }
        reqBody = Buffer.concat(chunks);
        reqHeaders["Content-Type"] = req.headers["content-type"] || "text/plain;charset=UTF-8";
      }

      try {
        const upstream = await fetch(target, {
          method: req.method === "POST" ? "POST" : "GET",
          signal: AbortSignal.timeout(25000),
          redirect: "follow",
          headers: reqHeaders,
          ...(reqBody ? { body: reqBody } : {})
        });
        const text = await upstream.text();
        const ct = upstream.headers.get("content-type") || "text/html; charset=utf-8";
        return send(res, upstream.status, text, ct);
      } catch (fetchErr) {
        // Fallback for servers with malformed/multi-line HTTP headers (e.g. sumbar-computer.com)
        if (fetchErr?.cause?.name !== "HTTPParserError" && !/HTTPParserError|Invalid header/i.test(String(fetchErr?.cause || fetchErr))) {
          throw fetchErr;
        }
        const mod = targetUrlObj.protocol === "https:" ? https : http;
        const fallbackRes = await new Promise((resolve, reject) => {
          const r = mod.request(target, {
            method: req.method === "POST" ? "POST" : "GET",
            insecureHTTPParser: true,
            timeout: 25000,
            headers: { ...reqHeaders, "Accept-Encoding": "gzip" }
          }, (up) => {
            const chunks = [];
            const enc = up.headers["content-encoding"];
            const stream = enc === "gzip" ? up.pipe(zlib.createGunzip()) : up;
            stream.on("data", (c) => chunks.push(c));
            stream.on("end", () => resolve({
              status: up.statusCode || 200,
              ct: up.headers["content-type"] || "text/html; charset=utf-8",
              body: Buffer.concat(chunks)
            }));
            stream.on("error", reject);
          });
          r.on("error", reject);
          if (reqBody) r.write(reqBody);
          r.end();
        });
        return send(res, fallbackRes.status, fallbackRes.body, fallbackRes.ct);
      }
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
