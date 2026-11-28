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

  let activeList = [];
  let matchers = [];

  // ─── Normalize messy titles before matching ────────────────────────────────
  function normalizeTitle(title) {
    return title
      // Strip store comparison notes like "(аналог GTX 1060)" or "| аналог RTX 3060"
      .replace(/\(\s*\u0430\u043d\u0430\u043b\u043e\u0433[^)]*\)/gi, " ")
      .replace(/(?:^|[|])\s*\u0430\u043d\u0430\u043b\u043e\u0433[^|]*/gi, " ")
      .replace(/\|/g, " ")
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
      if (/mobile|laptop|notebook/i.test(form) || /\b(mobile|laptop|notebook|max-q)\b/i.test(name)) continue;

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

  // ─── Sync all desktop GPU pages from Technical City (via proxy) ──────────
  async function fetchTcPage(proxyBase, pg) {
    const target = `https://technical.city/en/video/rating${pg > 1 ? `?pg=${pg}` : ""}`;
    const url = proxyBase ? `${proxyBase}${encodeURIComponent(target)}` : target;
    let lastErr;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
        if (res.ok) return await res.text();
        lastErr = new Error(`Technical City HTTP ${res.status}`);
        if (res.status < 500) break;
      } catch (err) {
        lastErr = err;
      }
      if (attempt === 0) await new Promise((r) => setTimeout(r, 600));
    }
    throw lastErr;
  }

  function detectMaxPage(html) {
    const pgs = [...html.matchAll(/\?pg=(\d+)/g)].map((m) => Number(m[1]));
    return pgs.length ? Math.min(20, Math.max(1, ...pgs)) : 1;
  }

  async function syncFromTechnicalCity(proxyBase, pages = null) {
    const all = [];
    const seen = new Set();

    const addRows = (html) => {
      for (const r of parseTcHtml(html)) {
        const k = normGpuKey(r.name);
        if (k && !seen.has(k)) { seen.add(k); all.push(r); }
      }
    };

    const firstHtml = await fetchTcPage(proxyBase, 1);
    addRows(firstHtml);

    const detectedMax = detectMaxPage(firstHtml);
    const totalPages = pages ? Math.min(pages, detectedMax) : detectedMax;

    // Fetch remaining pages in gentle batches of 2 to avoid upstream rate limits
    const BATCH = 2;
    for (let start = 2; start <= totalPages; start += BATCH) {
      const batch = [];
      for (let pg = start; pg < start + BATCH && pg <= totalPages; pg++) {
        batch.push(fetchTcPage(proxyBase, pg).catch(() => null));
      }
      const htmls = await Promise.all(batch);
      for (const html of htmls) {
        if (html) addRows(html);
      }
    }

    if (all.length > 0) {
      rebuildMatchers(all);
      const compact = activeList.map((g) => ({ name: g.name, score: g.score, tcUrl: g.tcUrl }));
      try {
        localStorage.setItem(TC_CACHE_KEY, JSON.stringify({ ts: Date.now(), list: compact }));
      } catch (e) {
        console.warn("GPU cache save failed:", e);
      }
      return { count: all.length, total: activeList.length };
    }
    throw new Error(`No GPU rows parsed from Technical City (HTML length: ${firstHtml.length}).`);
  }

  function readCacheRaw() {
    try {
      return JSON.parse(localStorage.getItem(TC_CACHE_KEY) || "null");
    } catch {
      return null;
    }
  }

  function isTechCityCached() {
    const raw = readCacheRaw();
    return !!(raw?.list?.length && Date.now() - raw.ts < TC_CACHE_TTL);
  }

  function cacheTimestamp() {
    return readCacheRaw()?.ts || null;
  }

  function clearCache() {
    localStorage.removeItem(TC_CACHE_KEY);
    activeList = [];
    matchers = [];
  }

  // ─── Init: load cached Technical City data (even if stale, for offline) ──
  (function loadCached() {
    const raw = readCacheRaw();
    if (raw?.list?.length) {
      rebuildMatchers(raw.list);
    }
  })();

  App.benchmarks = {
    get list() { return activeList; },
    isTechCityCached,
    cacheTimestamp,
    clearCache,
    matchRegex,
    syncFromTechnicalCity,
    normalizeTitle
  };
})((window.App = window.App || {}));
