(function (App) {
  "use strict";

  const TC_CACHE_KEY = "gpu_ranker_techcity_v2";
  const TC_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 h

  // ─── Build Technical City URL slug from GPU name ───────────────────────────
  function buildTcUrl(name, tcPath) {
    if (tcPath) return `https://technical.city${tcPath}`;
    // Fallback: derive slug from name
    const slug = name
      .replace(/^NVIDIA\s+GeForce\s+/i, "GeForce-")
      .replace(/^AMD\s+Radeon\s+/i, "Radeon-")
      .replace(/^Intel\s+/i, "")
      .replace(/\s+/g, "-");
    return `https://technical.city/en/video/${slug}`;
  }

  // ─── Detect brand ─────────────────────────────────────────────────────────
  function detectBrand(name) {
    if (/nvidia|geforce|rtx|gtx|quadro/i.test(name)) return "NVIDIA";
    if (/amd|radeon|rx\s*\d|vega/i.test(name)) return "AMD";
    if (/intel|arc\s*a\d/i.test(name)) return "Intel";
    return "Other";
  }

  // ─── Build aliases from canonical name ────────────────────────────────────
  function buildAliases(name) {
    const clean = name.toLowerCase().trim();
    const short = clean.replace(/^(nvidia\s+geforce|amd\s+radeon|intel\s+arc)\s+/i, "").trim();
    const aliases = new Set([clean, short]);
    const codeOnly = short.replace(/^(rtx|gtx|gt|rx)\s+/i, "").trim();
    if (codeOnly.length >= 3 && /\d{3,4}/.test(codeOnly)) aliases.add(codeOnly);
    return Array.from(aliases);
  }

  // ─── Built-in fallback catalog ────────────────────────────────────────────
  const BASE = [
    // RTX 50
    { name: "NVIDIA GeForce RTX 5090", brand: "NVIDIA", score: 92.87 },
    { name: "NVIDIA GeForce RTX 5080", brand: "NVIDIA", score: 84.87 },
    { name: "NVIDIA GeForce RTX 5070 Ti", brand: "NVIDIA", score: 78.5 },
    { name: "NVIDIA GeForce RTX 5070", brand: "NVIDIA", score: 69.0 },
    { name: "NVIDIA GeForce RTX 5060 Ti", brand: "NVIDIA", score: 56.0 },
    { name: "NVIDIA GeForce RTX 5060", brand: "NVIDIA", score: 48.0 },
    { name: "NVIDIA GeForce RTX 5050", brand: "NVIDIA", score: 34.0 },
    // RTX 40
    { name: "NVIDIA GeForce RTX 4090", brand: "NVIDIA", score: 90.49 },
    { name: "NVIDIA GeForce RTX 4080 Super", brand: "NVIDIA", score: 80.5 },
    { name: "NVIDIA GeForce RTX 4080", brand: "NVIDIA", score: 78.2 },
    { name: "NVIDIA GeForce RTX 4070 Ti Super", brand: "NVIDIA", score: 71.4 },
    { name: "NVIDIA GeForce RTX 4070 Ti", brand: "NVIDIA", score: 67.5 },
    { name: "NVIDIA GeForce RTX 4070 Super", brand: "NVIDIA", score: 64.1 },
    { name: "NVIDIA GeForce RTX 4070", brand: "NVIDIA", score: 56.8 },
    { name: "NVIDIA GeForce RTX 4060 Ti", brand: "NVIDIA", score: 46.2 },
    { name: "NVIDIA GeForce RTX 4060", brand: "NVIDIA", score: 39.5 },
    // RTX 30
    { name: "NVIDIA GeForce RTX 3090 Ti", brand: "NVIDIA", score: 71.0 },
    { name: "NVIDIA GeForce RTX 3090", brand: "NVIDIA", score: 66.8 },
    { name: "NVIDIA GeForce RTX 3080 Ti", brand: "NVIDIA", score: 65.1 },
    { name: "NVIDIA GeForce RTX 3080", brand: "NVIDIA", score: 60.2 },
    { name: "NVIDIA GeForce RTX 3070 Ti", brand: "NVIDIA", score: 50.4 },
    { name: "NVIDIA GeForce RTX 3070", brand: "NVIDIA", score: 46.8 },
    { name: "NVIDIA GeForce RTX 3060 Ti", brand: "NVIDIA", score: 41.5 },
    { name: "NVIDIA GeForce RTX 3060", brand: "NVIDIA", score: 33.8 },
    { name: "NVIDIA GeForce RTX 3050", brand: "NVIDIA", score: 24.0 },
    // RTX 20 / GTX 16 / GTX 10 / older
    { name: "NVIDIA GeForce RTX 2080 Ti", brand: "NVIDIA", score: 48.2 },
    { name: "NVIDIA GeForce RTX 2080 Super", brand: "NVIDIA", score: 42.5 },
    { name: "NVIDIA GeForce RTX 2070 Super", brand: "NVIDIA", score: 38.6 },
    { name: "NVIDIA GeForce RTX 2060 Super", brand: "NVIDIA", score: 32.8 },
    { name: "NVIDIA GeForce RTX 2060", brand: "NVIDIA", score: 28.5 },
    { name: "NVIDIA GeForce GTX 1660 Ti", brand: "NVIDIA", score: 25.4 },
    { name: "NVIDIA GeForce GTX 1660 Super", brand: "NVIDIA", score: 24.6 },
    { name: "NVIDIA GeForce GTX 1660", brand: "NVIDIA", score: 22.1 },
    { name: "NVIDIA GeForce GTX 1650 Super", brand: "NVIDIA", score: 18.8 },
    { name: "NVIDIA GeForce GTX 1650", brand: "NVIDIA", score: 16.2 },
    { name: "NVIDIA GeForce GTX 1080 Ti", brand: "NVIDIA", score: 36.8 },
    { name: "NVIDIA GeForce GTX 1080", brand: "NVIDIA", score: 29.0 },
    { name: "NVIDIA GeForce GTX 1070 Ti", brand: "NVIDIA", score: 26.5 },
    { name: "NVIDIA GeForce GTX 1070", brand: "NVIDIA", score: 24.1 },
    { name: "NVIDIA GeForce GTX 1060", brand: "NVIDIA", score: 18.2 },
    { name: "NVIDIA GeForce GTX 1050 Ti", brand: "NVIDIA", score: 12.6 },
    { name: "NVIDIA GeForce GTX 1050", brand: "NVIDIA", score: 10.2 },
    { name: "NVIDIA GeForce GTX 980 Ti", brand: "NVIDIA", score: 21.5 },
    { name: "NVIDIA GeForce GTX 970", brand: "NVIDIA", score: 15.8 },
    { name: "NVIDIA GeForce GTX 960", brand: "NVIDIA", score: 11.2 },
    { name: "NVIDIA GeForce GTX 760", brand: "NVIDIA", score: 8.4 },
    { name: "NVIDIA GeForce GTX 950", brand: "NVIDIA", score: 9.0 },
    // AMD RX 9000
    { name: "AMD Radeon RX 9060 XT", brand: "AMD", score: 55.0 },
    // AMD RX 7000
    { name: "AMD Radeon RX 7900 XTX", brand: "AMD", score: 80.1 },
    { name: "AMD Radeon RX 7900 XT", brand: "AMD", score: 70.5 },
    { name: "AMD Radeon RX 7900 GRE", brand: "AMD", score: 64.2 },
    { name: "AMD Radeon RX 7800 XT", brand: "AMD", score: 57.5 },
    { name: "AMD Radeon RX 7700 XT", brand: "AMD", score: 49.8 },
    { name: "AMD Radeon RX 7600 XT", brand: "AMD", score: 41.2 },
    { name: "AMD Radeon RX 7600", brand: "AMD", score: 37.8 },
    // AMD RX 6000
    { name: "AMD Radeon RX 6950 XT", brand: "AMD", score: 66.2 },
    { name: "AMD Radeon RX 6900 XT", brand: "AMD", score: 63.0 },
    { name: "AMD Radeon RX 6800 XT", brand: "AMD", score: 58.4 },
    { name: "AMD Radeon RX 6800", brand: "AMD", score: 50.8 },
    { name: "AMD Radeon RX 6750 XT", brand: "AMD", score: 45.6 },
    { name: "AMD Radeon RX 6700 XT", brand: "AMD", score: 43.2 },
    { name: "AMD Radeon RX 6700", brand: "AMD", score: 38.5 },
    { name: "AMD Radeon RX 6650 XT", brand: "AMD", score: 36.8 },
    { name: "AMD Radeon RX 6600 XT", brand: "AMD", score: 34.6 },
    { name: "AMD Radeon RX 6600", brand: "AMD", score: 30.8 },
    { name: "AMD Radeon RX 6500 XT", brand: "AMD", score: 17.5 },
    // AMD RX 5000
    { name: "AMD Radeon RX 5700 XT", brand: "AMD", score: 31.8 },
    { name: "AMD Radeon RX 5700", brand: "AMD", score: 28.4 },
    { name: "AMD Radeon RX 5600 XT", brand: "AMD", score: 25.8 },
    { name: "AMD Radeon RX 5500 XT", brand: "AMD", score: 19.2 },
    // AMD RX 500 / 400
    { name: "AMD Radeon RX 590", brand: "AMD", score: 19.8 },
    { name: "AMD Radeon RX 580", brand: "AMD", score: 18.0 },
    { name: "AMD Radeon RX 570", brand: "AMD", score: 15.2 },
    { name: "AMD Radeon RX 480", brand: "AMD", score: 16.5 },
    { name: "AMD Radeon RX 560", brand: "AMD", score: 10.4 }
  ].map((g) => ({ ...g, tcUrl: buildTcUrl(g.name, null) }));

  let activeList = [];
  let matchers = [];

  // ─── Normalize messy titles before matching ────────────────────────────────
  function normalizeTitle(title) {
    return title
      .replace(/\b(rtx|gtx|rx|gt)(\d)/gi, "$1 $2")
      .replace(/(\d{3,4})(ti|xtx|xt|gre|super)\b/gi, "$1 $2")
      .replace(/(\d{3,4})s\b/gi, "$1 super")
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  // ─── Canonical dedupe key (strips brand prefix + case/punctuation) ─────────
  function normGpuKey(name = "") {
    return String(name)
      .toLowerCase()
      .replace(/\b(nvidia|geforce|amd|radeon|intel|arc)\b/gi, "")
      .replace(/[^a-z0-9]/g, "");
  }

  function dedupeGpuList(list) {
    const out = [];
    const seen = new Set();
    for (const item of list) {
      const k = normGpuKey(item.name);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push(item);
    }
    return out;
  }

  function rebuildMatchers(list) {
    activeList = dedupeGpuList(list).map((g) => ({
      ...g,
      brand: g.brand || detectBrand(g.name),
      aliases: g.aliases || buildAliases(g.name),
      tcUrl: g.tcUrl || buildTcUrl(g.name, g.tcPath || null)
    }));
    matchers = activeList
      .flatMap((gpu) =>
        gpu.aliases.map((alias) => {
          const escaped = escapeRegExp(alias.trim()).replace(/\s+/g, "\\s*");
          return {
            alias,
            re: new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, "i"),
            gpu
          };
        })
      )
      .sort((a, b) => b.alias.length - a.alias.length);
  }

  function matchRegex(title) {
    const norm = normalizeTitle(title);
    for (const m of matchers) {
      if (m.re.test(norm)) return m.gpu;
    }
    return null;
  }

  // ─── Parse Technical City rating page HTML ────────────────────────────────
  function parseTcHtml(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const rows = doc.querySelectorAll("tr[data-id]");
    const out = [];

    for (const row of rows) {
      const link = row.querySelector("td:nth-child(2) a[href]");
      const img = row.querySelector("img.item_photo");
      const name = img?.getAttribute("title")?.trim() || link?.textContent?.trim();
      const href = link?.getAttribute("href") || null;
      const form = row.querySelector("td:nth-child(3) i")?.getAttribute("title") || "";
      const tds = row.querySelectorAll("td");
      const score = parseFloat(tds[3]?.textContent?.trim());

      if (!name || !Number.isFinite(score)) continue;
      if (/mobile|laptop/i.test(form) || /\b(mobile|laptop|max-q)\b/i.test(name)) continue;

      out.push({
        name,
        brand: detectBrand(name),
        score,
        tcUrl: buildTcUrl(name, href),
        tcId: row.getAttribute("data-id") || null
      });
    }
    return out;
  }

  // ─── Sync from Technical City (via proxy) ────────────────────────────────
  async function syncFromTechnicalCity(proxyBase, pages = 5) {
    const all = [];
    const seen = new Set();

    for (let pg = 1; pg <= pages; pg++) {
      const target = `https://technical.city/en/video/rating${pg > 1 ? `?pg=${pg}` : ""}`;
      const url = proxyBase ? `${proxyBase}${encodeURIComponent(target)}` : target;
      const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!res.ok) throw new Error(`Technical City HTTP ${res.status}`);
      const html = await res.text();
      for (const r of parseTcHtml(html)) {
        const k = normGpuKey(r.name);
        if (k && !seen.has(k)) { seen.add(k); all.push(r); }
      }
    }

    if (all.length > 20) {
      // Merge: live list first, then fill in base models not found live (case/brand-insensitive)
      const merged = [...all];
      for (const b of BASE) {
        const k = normGpuKey(b.name);
        if (k && !seen.has(k)) { seen.add(k); merged.push(b); }
      }
      rebuildMatchers(merged);
      try {
        localStorage.setItem(TC_CACHE_KEY, JSON.stringify({ ts: Date.now(), list: merged }));
      } catch { /* quota */ }
      return { count: all.length, total: merged.length };
    }
    return { count: 0, total: activeList.length };
  }

  // ─── Init: load cache or base ─────────────────────────────────────────────
  function loadCachedOrBase() {
    try {
      const raw = JSON.parse(localStorage.getItem(TC_CACHE_KEY) || "null");
      if (raw?.list?.length && Date.now() - raw.ts < TC_CACHE_TTL) {
        rebuildMatchers(raw.list);
        return { cached: true, count: raw.list.length, ts: raw.ts };
      }
    } catch { /* corrupt cache */ }
    rebuildMatchers(BASE);
    return { cached: false, count: BASE.length, ts: null };
  }

  const initInfo = loadCachedOrBase();

  App.benchmarks = {
    get list() { return activeList; },
    isTechCityCached: () => initInfo.cached,
    cacheTimestamp: () => initInfo.ts,
    matchRegex,
    syncFromTechnicalCity,
    normalizeTitle
  };
})((window.App = window.App || {}));
