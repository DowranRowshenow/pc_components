(function (App) {
  "use strict";

  const TC_CPU_CACHE_KEY = "gpu_ranker_cpu_tc_v1";
  const TC_CPU_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 h

  // ─── Build Technical City CPU URL ─────────────────────────────────────────
  function buildTcCpuUrl(name, tcPath) {
    if (tcPath) return `https://technical.city${tcPath}`;
    // Technical City keeps "Core-" and "Ryzen-" (e.g. /en/cpu/Core-i9-14900K, /en/cpu/Ryzen-7-7800X3D)
    const slug = name
      .replace(/^Intel\s+/i, "")
      .replace(/^AMD\s+/i, "")
      .replace(/\s+/g, "-");
    return `https://technical.city/en/cpu/${slug}`;
  }

  function normCpuKey(name = "") {
    return String(name)
      .toLowerCase()
      .replace(/\b(intel|amd)\b/gi, "")
      .replace(/[^a-z0-9]/g, "");
  }

  function detectCpuClass(name = "") {
    if (/\b(xeon|epyc|opteron|threadripper|lga\s*(?:2011|2066|1356|1366|3647|4189|4677)|sp3|sp5|strx4|e[357]-?\d{4})\b/i.test(name)) {
      return "server";
    }
    return "desktop";
  }

  // ─── Detect brand ─────────────────────────────────────────────────────────
  function detectCpuBrand(name) {
    if (/intel|core\s*[iI]\d|core\s*ultra|xeon|pentium|celeron/i.test(name)) return "Intel";
    if (/amd|ryzen|threadripper|epyc|athlon/i.test(name)) return "AMD";
    return "Other";
  }

  // ─── Build aliases ────────────────────────────────────────────────────────
  function buildCpuAliases(name) {
    const clean = name.toLowerCase().trim();
    // Strip brand prefix ("intel core", "intel", "amd")
    const noBrand = clean.replace(/^(intel\s+core\s+|intel\s+|amd\s+)/i, "").trim();
    // Strip "core " / "processor " prefix too (e.g. "core i9-9900K" -> "i9-9900K", "processor cc150" -> "cc150")
    const noCore = noBrand.replace(/^(?:core|processor)\s+/i, "").trim();
    // Strip "ultra " prefix ("ultra 7 265K" -> "7 265K") – less useful but free
    const noUltra = noCore.replace(/^ultra\s+/i, "").trim();

    const aliases = new Set([clean, noBrand, noCore]);
    if (noUltra && noUltra !== noCore) aliases.add(noUltra);

    // Strip packaging/suffix words from shortest alias
    const base = noCore;
    const noSuffix = base.replace(/\s+(processor|cpu|tray|box|oem|mpk)\s*$/i, "").trim();
    if (noSuffix && noSuffix !== base) aliases.add(noSuffix);

    return Array.from(aliases).filter(Boolean);
  }

  let activeList = [];
  let matchers = [];

  // ─── Normalize messy titles before matching ────────────────────────────────
  function normalizeTitle(title) {
    return title
      // Strip store comparison notes like "(аналог i5-9400F)" or "| аналог Ultra 9 285K"
      .replace(/\(\s*\u0430\u043d\u0430\u043b\u043e\u0433[^)]*\)/gi, " ")
      .replace(/(?:^|[|])\s*\u0430\u043d\u0430\u043b\u043e\u0433[^|]*/gi, " ")
      // Fix Cyrillic lookalike letters inside model suffixes (e.g. 14900КF -> 14900KF)
      .replace(/(\d{3,5})[\u041a\u043a]([a-zA-Z]*)/gi, "$1K$2")
      .replace(/(\d{3,5})[\u0425\u0445]([a-zA-Z]*)/gi, "$1X$2")
      // Fix iN NNNN FIRST so model numbers are hyphenated before sockets are stripped
      .replace(/\bIntel\s+Ultra\s+/gi, "Intel Core Ultra ")       // "Intel Ultra 7 265K" -> "Intel Core Ultra 7 265K"
      .replace(/\bcore\s+(cc\d{3,4})\b/gi, "$1")                 // "Intel Core CC150" -> "Intel CC150"
      .replace(/\b(i[3579])[-\u2013\s]+(\d{4,5}[a-zA-Z]*)\b/gi, "$1-$2") // "i5 9400F" -> "i5-9400F"
      .replace(/\b(e[357])[-\u2013\s]+(\d{4})\s*(v\d)?\b/gi, (_, ser, num, ver) =>
        ver ? `${ser}-${num} ${ver.toLowerCase()}` : `${ser}-${num}`) // "Xeon E5 2676v3" -> "Xeon E5-2676 v3"
      .replace(/\bR([3579])[-\u2013\s]+(\d{4}[a-zA-Z0-9]*)\b/gi, "Ryzen $1 $2") // "R5 5600X" -> "Ryzen 5 5600X"
      .replace(/\b(ryzen)\s*([3579])[-\u2013\s]+(\d{4})/gi, "ryzen $2 $3") // "Ryzen5 5600" -> "Ryzen 5 5600"
      // Strip socket tokens (now safe — model numbers already hyphenated)
      .replace(/\s*\blga\s*\d{3,4}(?:\s*-?\s*v\d|-\d)?\b/gi, " ")
      .replace(/\b(am\s*[345]|sp[35]|strx4|fm[12]|tr4|lga1700|lga1851)\b/gi, " ")
      // Strip packaging / junk suffixes
      .replace(/\b(processor|cpu|tray|box|oem|mpk|used|new)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function dedupeCpuList(list) {
    const out = [];
    const seen = new Set();
    for (const item of list) {
      const k = normCpuKey(item.name);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push(item);
    }
    return out;
  }

  function rebuildMatchers(list) {
    activeList = dedupeCpuList(list).map((c) => {
      // Fix any legacy cached URLs that stripped "Core-" (e.g. /en/cpu/i9-14900K -> /en/cpu/Core-i9-14900K)
      const fixedUrl = c.tcPath
        ? buildTcCpuUrl(c.name, c.tcPath)
        : (c.tcUrl && /\/en\/cpu\/(?:i[3579]|Ultra)-/i.test(c.tcUrl) ? buildTcCpuUrl(c.name, null) : (c.tcUrl || buildTcCpuUrl(c.name, null)));
      return {
        ...c,
        brand: c.brand || detectCpuBrand(c.name),
        cpuClass: c.cpuClass || detectCpuClass(c.name),
        aliases: c.aliases || buildCpuAliases(c.name),
        tcUrl: fixedUrl
      };
    });
    matchers = activeList
      .flatMap((cpu) =>
        cpu.aliases.map((alias) => {
          const escaped = escapeRegExp(alias.trim()).replace(/\s+/g, "\\s*");
          return {
            alias,
            re: new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, "i"),
            cpu
          };
        })
      )
      .sort((a, b) => b.alias.length - a.alias.length);
  }

  function matchRegex(title) {
    const norm = normalizeTitle(title);
    for (const m of matchers) {
      if (m.re.test(norm)) return m.cpu;
    }
    return null;
  }

  // ─── Parse Technical City CPU rating HTML ─────────────────────────────────
  function parseTcCpuHtml(html) {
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
      if (/mobile|laptop|notebook/i.test(form) || /\b(mobile|laptop|notebook|u$|h$|hx$)\b/i.test(name)) continue;
      out.push({ name, brand: detectCpuBrand(name), cpuClass: detectCpuClass(name), score, tcUrl: buildTcCpuUrl(name, href), tcPath: href });
    }
    return out;
  }

  // ─── Sync all desktop/server CPUs from Technical City ────────────────────
  async function fetchTcCpuPage(proxyBase, path, pg) {
    const target = `https://technical.city${path}${pg > 1 ? `?pg=${pg}` : ""}`;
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

  function detectMaxCpuPage(html) {
    const pgs = [...html.matchAll(/\?pg=(\d+)/g)].map((m) => Number(m[1]));
    return pgs.length ? Math.min(25, Math.max(1, ...pgs)) : 1;
  }

  async function syncFromTechCity(proxyBase, pages = null) {
    const all = [];
    const seen = new Set();
    let lastError = null;
    const paths = ["/en/cpu/intel-rating", "/en/cpu/amd-rating"];

    const addRows = (html) => {
      for (const r of parseTcCpuHtml(html)) {
        const k = normCpuKey(r.name);
        if (k && !seen.has(k)) { seen.add(k); all.push(r); }
      }
    };

    for (const p of paths) {
      let firstHtml = null;
      try {
        firstHtml = await fetchTcCpuPage(proxyBase, p, 1);
        addRows(firstHtml);
      } catch (err) {
        lastError = err;
        continue;
      }

      const detectedMax = detectMaxCpuPage(firstHtml);
      const maxPages = Number(pages) > 0 ? Math.min(Number(pages), detectedMax) : detectedMax;

      const BATCH = 2;
      for (let start = 2; start <= maxPages; start += BATCH) {
        const batch = [];
        for (let pg = start; pg < start + BATCH && pg <= maxPages; pg++) {
          batch.push(fetchTcCpuPage(proxyBase, p, pg).catch((err) => { lastError = err; return null; }));
        }
        const htmls = await Promise.all(batch);
        for (const html of htmls) {
          if (html) addRows(html);
        }
      }
    }

    if (all.length > 0) {
      rebuildMatchers(all);
      const compact = activeList.map((c) => ({ name: c.name, score: c.score, tcPath: c.tcPath || null }));
      try {
        localStorage.setItem(TC_CPU_CACHE_KEY, JSON.stringify({ ts: Date.now(), list: compact }));
      } catch (e) {
        console.warn("CPU cache save failed:", e);
      }
      return { count: all.length, total: activeList.length };
    }
    if (lastError) throw lastError;
    throw new Error("No CPU rows parsed from Technical City.");
  }

  function isTechCityCached() {
    try {
      const raw = JSON.parse(localStorage.getItem(TC_CPU_CACHE_KEY) || "null");
      return !!(raw?.list?.length && Date.now() - raw.ts < TC_CPU_CACHE_TTL);
    } catch { return false; }
  }

  function cacheTimestamp() {
    try {
      const raw = JSON.parse(localStorage.getItem(TC_CPU_CACHE_KEY) || "null");
      return raw?.ts || null;
    } catch { return null; }
  }

  function clearCache() {
    localStorage.removeItem(TC_CPU_CACHE_KEY);
    activeList = [];
    matchers = [];
  }

  // ─── Init: load cached Technical City data (even if stale, for offline) ──
  (function loadCached() {
    try {
      const raw = JSON.parse(localStorage.getItem(TC_CPU_CACHE_KEY) || "null");
      if (raw?.list?.length) {
        rebuildMatchers(raw.list);
      }
    } catch { /* corrupt */ }
  })();

  App.cpuBenchmarks = {
    get list() { return activeList; },
    matchRegex,
    syncFromTechCity,
    normalizeTitle,
    isTechCityCached,
    cacheTimestamp,
    clearCache
  };
})((window.App = window.App || {}));
