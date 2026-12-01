(function (App) {
  "use strict";

  const GB_CPU_CACHE_KEY = "gpu_ranker_cpu_geekbench_v1";
  const GAMING_PARALLEL_FRACTION = 0.65;

  /**
   * Realistic Gaming Formula (Amdahl-Based):
   * p = x / ((1 - f) + (f / (y / x)))
   * where x = single-core score, y = multi-core score, f = parallel fraction.
   */
  function computeAmdahlGamingScore(singleCoreScore, multiCoreScore, f = GAMING_PARALLEL_FRACTION) {
    const x = Number(singleCoreScore);
    const y = Number(multiCoreScore);
    if (Number.isFinite(x) && x > 0 && Number.isFinite(y) && y > 0) {
      const speedup = y / x;
      const p = x / ((1 - f) + (f / speedup));
      return Math.round(p);
    }
    if (Number.isFinite(x) && x > 0) return Math.round(x);
    if (Number.isFinite(y) && y > 0) return Math.round(y);
    return 0;
  }

  function buildGeekbenchSearchUrl(name) {
    return `https://browser.geekbench.com/search?q=${encodeURIComponent(name || "")}`;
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

  function detectCpuBrand(name) {
    if (/intel|core\s*[iI]\d|core\s*ultra|xeon|pentium|celeron/i.test(name)) return "Intel";
    if (/amd|ryzen|threadripper|epyc|athlon/i.test(name)) return "AMD";
    if (/apple/i.test(name)) return "Apple";
    return "Other";
  }

  function buildCpuAliases(name) {
    const clean = name.toLowerCase().trim();
    const noBrand = clean.replace(/^(intel\s+core\s+|intel\s+|amd\s+)/i, "").trim();
    const noCore = noBrand.replace(/^(?:core|processor)\s+/i, "").trim();
    const noUltra = noCore.replace(/^ultra\s+/i, "").trim();

    const aliases = new Set([clean, noBrand, noCore]);
    if (noUltra && noUltra !== noCore) aliases.add(noUltra);

    const base = noCore;
    const noSuffix = base.replace(/\s+(processor|cpu|tray|box|oem|mpk)\s*$/i, "").trim();
    if (noSuffix && noSuffix !== base) aliases.add(noSuffix);

    return Array.from(aliases).filter(Boolean);
  }

  let activeList = [];
  let matchers = [];

  function normalizeTitle(title) {
    return title
      .replace(/\(\s*\u0430\u043d\u0430\u043b\u043e\u0433[^)]*\)/gi, " ")
      .replace(/(?:^|[|])\s*\u0430\u043d\u0430\u043b\u043e\u0433[^|]*/gi, " ")
      .replace(/(\d{3,5})[\u041a\u043a]([a-zA-Z]*)/gi, "$1K$2")
      .replace(/(\d{3,5})[\u0425\u0445]([a-zA-Z]*)/gi, "$1X$2")
      .replace(/\bIntel\s+Ultra\s+/gi, "Intel Core Ultra ")
      .replace(/\bcore\s+(cc\d{3,4})\b/gi, "$1")
      .replace(/\b(i[3579])[-\u2013\s]+(\d{4,5}[a-zA-Z]*)\b/gi, "$1-$2")
      .replace(/\b(e[357])[-\u2013\s]+(\d{4})\s*(v\d)?\b/gi, (_, ser, num, ver) =>
        ver ? `${ser}-${num} ${ver.toLowerCase()}` : `${ser}-${num}`)
      .replace(/\bR([3579])[-\u2013\s]+(\d{4}[a-zA-Z0-9]*)\b/gi, "Ryzen $1 $2")
      .replace(/\b(ryzen)\s*([3579])[-\u2013\s]+(\d{4})/gi, "ryzen $2 $3")
      .replace(/\s*\blga\s*\d{3,4}(?:\s*-?\s*v\d|-\d)?\b/gi, " ")
      .replace(/\b(am\s*[345]|sp[35]|strx4|fm[12]|tr4|lga1700|lga1851)\b/gi, " ")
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
      const singleCoreScore = Number.isFinite(Number(c.singleCoreScore)) ? Number(c.singleCoreScore) : null;
      const multiCoreScore = Number.isFinite(Number(c.multiCoreScore)) ? Number(c.multiCoreScore) : null;
      const gamingScore = c.score > 0
        ? Number(c.score)
        : computeAmdahlGamingScore(singleCoreScore, multiCoreScore);
      const brand = c.brand && c.brand !== "Unknown" ? c.brand : detectCpuBrand(c.name);
      return {
        ...c,
        brand,
        cpuClass: c.cpuClass || detectCpuClass(c.name),
        singleCoreScore,
        multiCoreScore,
        score: gamingScore,
        aliases: c.aliases || buildCpuAliases(c.name),
        gbUrl: c.gbUrl || buildGeekbenchSearchUrl(c.name)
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

  function extractCpuNameFromTitle(title = "") {
    const norm = normalizeTitle(title);
    const patterns = [
      /\b(?:intel\s+)?core\s+ultra\s+[3579]\s+\d{3}[a-z]{0,3}\b/i,
      /\b(?:intel\s+)?core\s+i[3579]-\d{4,5}[a-z]{0,3}\b/i,
      /\b(?:intel\s+)?(?:core\s+)?cc\d{3,4}\b/i,
      /\b(?:intel\s+)?xeon\s+e[357]-\d{4}(?:\s+v\d)?\b/i,
      /\b(?:amd\s+)?ryzen\s+[3579]\s+\d{4}[a-z0-9]{0,4}\b/i,
      /\b(?:amd\s+)?threadripper\s+(?:pro\s+)?\d{4}[a-z]{0,3}\b/i,
      /\b(?:amd\s+)?epyc\s+\d{4}[a-z]{0,2}\b/i
    ];
    for (const re of patterns) {
      const m = norm.match(re);
      if (m) {
        let hit = m[0].trim();
        if (/^core\b/i.test(hit)) hit = `Intel ${hit}`;
        else if (/^i[3579]-/i.test(hit)) hit = `Intel Core ${hit}`;
        else if (/^(xeon|cc\d)/i.test(hit)) hit = `Intel ${hit}`;
        else if (/^(ryzen|threadripper|epyc)/i.test(hit)) hit = `AMD ${hit}`;
        return hit.replace(/\s+/g, " ");
      }
    }
    return null;
  }

  function resolveGeekbenchApiUrl(proxyBase, forceRefresh = false) {
    let base = "";
    if (proxyBase && /^https?:\/\//i.test(proxyBase)) {
      try {
        base = new URL(proxyBase).origin;
      } catch {
        base = "";
      }
    }
    return `${base}/api/benchmarks/cpu/geekbench${forceRefresh ? "?force=1" : ""}`;
  }

  async function syncFromGeekbench(proxyBase, forceRefresh = false) {
    const url = resolveGeekbenchApiUrl(proxyBase, forceRefresh);
    const res = await fetch(url, { signal: AbortSignal.timeout(45000) });
    if (!res.ok) {
      let msg = `Geekbench API HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        if (errJson?.error) msg = errJson.error;
      } catch { /* ignore */ }
      throw new Error(msg);
    }

    const payload = await res.json();
    const rawRows = Array.isArray(payload?.data) ? payload.data : [];
    const normalized = rawRows
      .filter((r) => r?.name && (r.singleCoreScore > 0 || r.multiCoreScore > 0))
      .map((r) => ({
        name: r.name,
        brand: r.manufacturer && r.manufacturer !== "Unknown" ? r.manufacturer : detectCpuBrand(r.name),
        cpuClass: detectCpuClass(r.name),
        singleCoreScore: r.singleCoreScore ?? null,
        multiCoreScore: r.multiCoreScore ?? null,
        score: computeAmdahlGamingScore(r.singleCoreScore, r.multiCoreScore),
        clockGhz: r.clockGhz ?? null,
        cores: r.cores ?? null
      }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score);

    if (!normalized.length) {
      throw new Error("No CPU benchmark rows returned from Geekbench.");
    }

    rebuildMatchers(normalized);
    const compact = activeList.map((c) => ({
      name: c.name,
      brand: c.brand,
      cpuClass: c.cpuClass,
      singleCoreScore: c.singleCoreScore,
      multiCoreScore: c.multiCoreScore,
      score: c.score,
      clockGhz: c.clockGhz ?? null,
      cores: c.cores ?? null
    }));

    try {
      localStorage.setItem(GB_CPU_CACHE_KEY, JSON.stringify({ ts: Date.now(), list: compact }));
    } catch (e) {
      console.warn("CPU Geekbench cache save failed:", e);
    }

    return { count: normalized.length, total: activeList.length, cached: Boolean(payload?.meta?.cached) };
  }

  function isCached() {
    try {
      const raw = JSON.parse(localStorage.getItem(GB_CPU_CACHE_KEY) || "null");
      return Boolean(raw?.list?.length);
    } catch {
      return false;
    }
  }

  function cacheTimestamp() {
    try {
      const raw = JSON.parse(localStorage.getItem(GB_CPU_CACHE_KEY) || "null");
      return raw?.ts || null;
    } catch {
      return null;
    }
  }

  function clearCache() {
    localStorage.removeItem(GB_CPU_CACHE_KEY);
    activeList = [];
    matchers = [];
  }

  // Load cached Geekbench CPU data on startup (fetch only once)
  (function loadCached() {
    try {
      const raw = JSON.parse(localStorage.getItem(GB_CPU_CACHE_KEY) || "null");
      if (raw?.list?.length) {
        rebuildMatchers(raw.list);
      }
    } catch { /* corrupt */ }
  })();

  App.cpuBenchmarks = {
    sourceName: "Geekbench",
    get list() { return activeList; },
    matchRegex,
    extractCpuNameFromTitle,
    syncFromGeekbench,
    syncFromTechCity: syncFromGeekbench,
    normalizeTitle,
    computeAmdahlGamingScore,
    isCached,
    isTechCityCached: isCached,
    cacheTimestamp,
    clearCache
  };
})((window.App = window.App || {}));
