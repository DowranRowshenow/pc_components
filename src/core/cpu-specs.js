(function (App) {
  "use strict";

  const CPU_SPECS_CACHE_KEY = "gpu_ranker_cpu_specs_cache_v1";
  let tcCpuSpecsCache = null;

  function readCpuSpecsCache() {
    if (tcCpuSpecsCache) return tcCpuSpecsCache;
    try {
      tcCpuSpecsCache = JSON.parse(localStorage.getItem(CPU_SPECS_CACHE_KEY) || "{}") || {};
    } catch {
      tcCpuSpecsCache = {};
    }
    return tcCpuSpecsCache;
  }

  function writeCpuSpecsCache(cache) {
    tcCpuSpecsCache = cache;
    try {
      localStorage.setItem(CPU_SPECS_CACHE_KEY, JSON.stringify(cache));
    } catch { /* quota */ }
  }

  function getCachedCpuSpec(name) {
    const key = String(name || "").toLowerCase().replace(/\s+/g, " ").trim();
    if (!key) return null;
    return readCpuSpecsCache()[key] || null;
  }

  async function prefetchSpecs(models = []) {
    const cache = readCpuSpecsCache();
    const missing = models.filter((m) => {
      const k = String(m?.name || "").toLowerCase().replace(/\s+/g, " ").trim();
      return k && (!cache[k] || cache[k].releaseYear === undefined);
    });
    if (!missing.length) return;

    const CHUNK_SIZE = 6;
    for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
      const chunk = missing.slice(i, i + CHUNK_SIZE);
      try {
        const res = await fetch("/api/specs/batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(60000),
          body: JSON.stringify({
            category: "cpu",
            items: chunk.map((m) => ({ name: m.name, url: m.tcUrl || null }))
          })
        });
        if (!res.ok) continue;
        const json = await res.json();
        const fetched = json?.data || {};
        let updated = false;
        for (const [name, spec] of Object.entries(fetched)) {
          const k = name.toLowerCase().replace(/\s+/g, " ").trim();
          if (k && spec) {
            cache[k] = spec;
            updated = true;
          }
        }
        if (updated) writeCpuSpecsCache(cache);
      } catch { /* offline or relay unavailable */ }
    }
  }

  function resolveCpuSpecs(canonicalName = "", title = "") {
    const src = canonicalName || title;
    const tc = getCachedCpuSpec(canonicalName);
    const hasF = /(?:\d|k)f\b/i.test(src);
    const isX3d = /x3d\b/i.test(src);
    const cpuClass = /\b(xeon|epyc|opteron|threadripper|lga\s*(?:2011|2066|1356|1366|3647|4189|4677)|sp3|sp5|strx4|e[357]-?\d{4})\b/i.test(title || src)
      ? "server"
      : "desktop";

    if (!tc) {
      return {
        statsMatched: false,
        arch: null,
        socket: null,
        ddr: null,
        pcie: null,
        igpu: false,
        igpuNote: "",
        isX3d,
        cpuClass,
        cores: null,
        threads: null,
        tdp: null,
        cacheL3: null,
        releaseYear: null
      };
    }

    const igpu = Boolean(tc.igpu && !hasF);
    return {
      statsMatched: true,
      arch: tc.arch || null,
      socket: tc.socket || null,
      ddr: tc.ddr || null,
      pcie: tc.pcie || null,
      igpu,
      igpuNote: igpu ? (tc.igpuNote || "Integrated Graphics") : "",
      isX3d,
      cpuClass,
      cores: tc.cores ?? null,
      threads: tc.threads ?? null,
      tdp: tc.tdp ?? null,
      cacheL3: tc.cacheL3 ?? null,
      baseClock: tc.baseClock || null,
      boostClock: tc.boostClock || null,
      releaseYear: tc.releaseYear ?? null
    };
  }

  function matchesCpuFeatureFilter(specs, filterKey) {
    if (!filterKey || filterKey === "all") return true;
    if (!specs) return false;
    switch (filterKey) {
      case "x3d": return specs.isX3d;
      case "igpu": return specs.igpu;
      case "ddr5": return Boolean(specs.ddr && specs.ddr.includes("5"));
      case "pcie5": return specs.pcie === "PCIe 5.0";
      case "c8plus": return Number(specs.cores) >= 8;
      case "c12plus": return Number(specs.cores) >= 12;
      case "c16plus": return Number(specs.cores) >= 16;
      case "zen4": return Boolean(specs.arch && /zen\s*4|raphael|granite/i.test(specs.arch));
      case "zen5": return Boolean(specs.arch && /zen\s*5|granite/i.test(specs.arch));
      default: return true;
    }
  }

  App.cpuSpecs = {
    resolveCpuSpecs,
    prefetchSpecs,
    clearCache: () => { tcCpuSpecsCache = {}; localStorage.removeItem(CPU_SPECS_CACHE_KEY); },
    matchesCpuFeatureFilter
  };
})((window.App = window.App || {}));
