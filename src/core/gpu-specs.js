(function (App) {
  "use strict";

  const GPU_SPECS_CACHE_KEY = "gpu_ranker_gpu_specs_cache_v1";
  let tcGpuSpecsCache = null;

  function readGpuSpecsCache() {
    if (tcGpuSpecsCache) return tcGpuSpecsCache;
    try {
      tcGpuSpecsCache = JSON.parse(localStorage.getItem(GPU_SPECS_CACHE_KEY) || "{}") || {};
    } catch {
      tcGpuSpecsCache = {};
    }
    return tcGpuSpecsCache;
  }

  function writeGpuSpecsCache(cache) {
    tcGpuSpecsCache = cache;
    try {
      localStorage.setItem(GPU_SPECS_CACHE_KEY, JSON.stringify(cache));
    } catch { /* quota */ }
  }

  function getCachedGpuSpec(name) {
    const key = String(name || "").toLowerCase().replace(/\s+/g, " ").trim();
    if (!key) return null;
    return readGpuSpecsCache()[key] || null;
  }

  async function prefetchSpecs(models = []) {
    const cache = readGpuSpecsCache();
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
            category: "gpu",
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
        if (updated) writeGpuSpecsCache(cache);
      } catch { /* offline or relay unavailable */ }
    }
  }

  function parseVramFromTitle(title = "") {
    const m = title.match(/\b(4|6|8|10|11|12|16|20|24|32|48)\s*g(?:b|ig)?\b/i);
    if (!m) return null;
    const gb = Number(m[1]);
    if (gb === 16 && /rx\s*560|gtx\s*1650/i.test(title)) return null;
    return gb;
  }

  function resolveSpecs(canonicalName = "", title = "", rawScore = 0, aiMeta = null) {
    const tc = getCachedGpuSpec(canonicalName);
    const titleGb = parseVramFromTitle(title);
    const aiGb = aiMeta?.vramGb ? Number(aiMeta.vramGb) : null;
    const vramGb = titleGb || tc?.vramGb || aiGb || null;
    const vramType = tc?.vramType || "";
    const vramDisplay = titleGb
      ? `${titleGb} GB${vramType ? ` ${vramType}` : ""}`
      : (tc?.vramDisplay || (vramGb ? `${vramGb} GB` : "—"));

    const hasRt = Boolean(tc?.hasRt);
    const hasDlss = Boolean(tc?.hasDlss);
    const rtScore = rawScore > 0 && hasRt ? Number((rawScore * 0.85).toFixed(1)) : 0;
    const vramBonus = vramGb >= 16 ? 3 : vramGb >= 12 ? 1.5 : 0;
    const featureScore = rawScore > 0
      ? Number((rawScore * 0.70 + rtScore * 0.20 + (hasDlss ? 2 : 0) + vramBonus).toFixed(1))
      : 0;

    return {
      statsMatched: Boolean(tc),
      arch: tc?.arch || "Unknown",
      vramGb,
      vramDisplay,
      vramType,
      dlss: hasDlss ? "DLSS" : "—",
      frameGen: "—",
      rtGen: hasRt ? (tc?.rtCores ? `${tc.rtCores} RT Cores` : "Ray Tracing") : "—",
      rtScore,
      fp8: "—",
      fp8Short: "—",
      fp8Native: false,
      fp8Tier: 0,
      hasDlss,
      hasDlss5: false,
      hasMfg: false,
      hasFrameGen: false,
      hasRt,
      tdp: tc?.tdp ?? null,
      busWidth: tc?.busWidth ?? null,
      cudaCores: tc?.cudaCores ?? null,
      rtCores: tc?.rtCores ?? null,
      releaseYear: tc?.releaseYear ?? null,
      featureScore
    };
  }

  function matchesFeatureFilter(specs, filterKey) {
    if (!filterKey || filterKey === "all") return true;
    if (!specs) return false;
    switch (filterKey) {
      case "fp8": return specs.fp8Native;
      case "dlss5": return specs.hasDlss5;
      case "dlss": return specs.hasDlss;
      case "fg": return specs.hasFrameGen;
      case "rt": return specs.hasRt;
      case "vram12": return Number(specs.vramGb) >= 12;
      case "vram16": return Number(specs.vramGb) >= 16;
      default: return true;
    }
  }

  App.gpuSpecs = {
    parseVramFromTitle,
    resolveSpecs,
    prefetchSpecs,
    clearCache: () => { tcGpuSpecsCache = {}; localStorage.removeItem(GPU_SPECS_CACHE_KEY); },
    matchesFeatureFilter
  };
})((window.App = window.App || {}));
