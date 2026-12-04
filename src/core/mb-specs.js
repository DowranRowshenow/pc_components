(function (App) {
  "use strict";

  const MB_SPECS_CACHE_KEY = "gpu_ranker_mb_specs_cache_v1";
  let mbSpecsCache = null;

  const BRAND_PATTERNS = [
    [/\basus\b|\brog\b|\btuf\b|\bprime\b|\bstrix\b/i, "ASUS"],
    [/\bmsi\b|\bmag\b|\bmpg\b|\bmeg\b|\bpro\s+[a-z]?\d{3}/i, "MSI"],
    [/\bgigabyte\b|\baorus\b|\bud\b/i, "Gigabyte"],
    [/\basrock\b|\btaichi\b|\bsteel\s*legend\b|\bphantom\s*gaming\b|\bpro\s*rs\b/i, "ASRock"],
    [/\bbiostar\b/i, "Biostar"],
    [/\bmaxsun\b/i, "Maxsun"],
    [/\bcolorful\b|\bbattle-?ax\b/i, "Colorful"],
    [/\bmachinist\b/i, "Machinist"],
    [/\bhuananzhi\b/i, "Huananzhi"]
  ];

  function readMbSpecsCache() {
    if (mbSpecsCache) return mbSpecsCache;
    try {
      mbSpecsCache = JSON.parse(localStorage.getItem(MB_SPECS_CACHE_KEY) || "{}") || {};
    } catch {
      mbSpecsCache = {};
    }
    return mbSpecsCache;
  }

  function writeMbSpecsCache(cache) {
    mbSpecsCache = cache;
    try {
      localStorage.setItem(MB_SPECS_CACHE_KEY, JSON.stringify(cache));
    } catch { /* quota */ }
  }

  function clearCache() {
    mbSpecsCache = {};
    try {
      localStorage.removeItem(MB_SPECS_CACHE_KEY);
    } catch { /* ignore */ }
  }

  function getCachedMbSpec(name) {
    const key = String(name || "").toLowerCase().replace(/\s+/g, " ").trim();
    if (!key) return null;
    return readMbSpecsCache()[key] || null;
  }

  async function prefetchSpecs(models = []) {
    const cache = readMbSpecsCache();
    const missing = models.filter((m) => {
      const k = String(m?.name || m || "").toLowerCase().replace(/\s+/g, " ").trim();
      return k && (!cache[k] || !cache[k].fetchedAt);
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
            category: "mb",
            items: chunk.map((m) => (typeof m === "string" ? { name: m } : { name: m.name, url: m.mbdbUrl || null }))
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
        if (updated) writeMbSpecsCache(cache);
      } catch { /* offline or relay unavailable */ }
    }
  }

  function detectBrand(title = "") {
    for (const [re, name] of BRAND_PATTERNS) {
      if (re.test(title)) return name;
    }
    return "Other";
  }

  function extractExplicitChipset(title = "") {
    const m = String(title).match(/\b([XZBAHW]\d{3}[EM]?|X99|X79)\b/i);
    return m ? m[1].toUpperCase() : null;
  }

  function extractExplicitSocket(title = "") {
    const m = String(title).match(/\b(lga\s*(?:1851|1700|1200|1151|1150|1155|2011)|am[345]\+?)\b/i);
    return m ? m[1].toUpperCase().replace(/\s+/g, "") : null;
  }

  function extractExplicitDdr(title = "") {
    if (/\bddr5\b/i.test(title)) return "DDR5";
    if (/\bddr4\b/i.test(title)) return "DDR4";
    if (/\bddr3\b/i.test(title)) return "DDR3";
    return null;
  }

  function extractExplicitFormFactor(title = "") {
    if (/\be-?atx\b/i.test(title)) return "E-ATX";
    if (/\b(?:mini-?itx|mitx)\b/i.test(title)) return "Mini-ITX";
    if (/\b(?:micro-?atx|m-?atx|matx)\b/i.test(title)) return "mATX";
    if (/\batx\b/i.test(title)) return "ATX";
    return null;
  }

  function cleanMbTitle(title = "") {
    return String(title)
      .replace(/^(?:материнская\s+плата|мат\.?\s*плата|мп|motherboard|mainboard|anakart)\s*/i, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function resolveMbSpecs(canonicalName = "", title = "") {
    const text = title || canonicalName;
    const db = getCachedMbSpec(canonicalName);

    const explicitSocket = extractExplicitSocket(text);
    const explicitChipset = extractExplicitChipset(text);
    const explicitDdr = extractExplicitDdr(text);
    const explicitFormFactor = extractExplicitFormFactor(text);
    const explicitWifi = /\b(?:wi-?fi|wifi)\b/i.test(text);
    const explicitPcie5 = /\bpcie\s*5(?:\.0)?\b/i.test(text);

    if (db && db.found) {
      return {
        statsMatched: true,
        socket: db.socket || explicitSocket || null,
        chipset: db.chipset || explicitChipset || null,
        ddr: db.ddr || explicitDdr || null,
        formFactor: db.formFactor || explicitFormFactor || null,
        wifi: Boolean(db.wifi || explicitWifi),
        pcie5: Boolean(db.pcie5 || explicitPcie5),
        releaseYear: db.releaseYear || null,
        maxRamGb: db.maxRamGb || null,
        maxRamSpeed: db.maxRamSpeed || null,
        audioChip: db.audioChip || null,
        lanSpeed: db.lanSpeed || null,
        m2Count: db.m2Count || null,
        mbdbUrl: db.mbdbUrl || null
      };
    }

    return {
      statsMatched: false,
      socket: explicitSocket,
      chipset: explicitChipset,
      ddr: explicitDdr,
      formFactor: explicitFormFactor,
      wifi: explicitWifi,
      pcie5: explicitPcie5,
      releaseYear: null,
      maxRamGb: null,
      maxRamSpeed: null,
      audioChip: null,
      lanSpeed: null,
      m2Count: null,
      mbdbUrl: null
    };
  }

  function matchesMbFeatureFilter(specs, filterKey) {
    if (!filterKey || filterKey === "all") return true;
    if (!specs) return false;
    switch (filterKey) {
      case "ddr5": return Boolean(specs.ddr && specs.ddr.includes("5"));
      case "ddr4": return Boolean(specs.ddr && specs.ddr.includes("4"));
      case "wifi": return Boolean(specs.wifi);
      case "pcie5": return Boolean(specs.pcie5);
      case "atx": return specs.formFactor === "ATX";
      case "matx": return specs.formFactor === "mATX";
      case "itx": return specs.formFactor === "Mini-ITX";
      default: return true;
    }
  }

  const mbNormalizer = {
    async normalizeListings(listings = []) {
      const prepared = listings.map((item) => ({
        item,
        canonicalName: cleanMbTitle(item.title) || item.title,
        brand: detectBrand(item.title),
        fullText: `${item.title || ""} ${item.description || ""}`
      }));

      const uniqueMap = new Map();
      for (const p of prepared) {
        const k = String(p.canonicalName || "").toLowerCase().replace(/\s+/g, " ").trim();
        if (k && !uniqueMap.has(k)) {
          uniqueMap.set(k, { name: p.canonicalName });
        }
      }

      if (uniqueMap.size) {
        await prefetchSpecs([...uniqueMap.values()]);
      }

      return prepared.map(({ item, canonicalName, brand, fullText }) => {
        const specs = resolveMbSpecs(canonicalName, fullText);
        const isUsed = /\b(?:used|б\/у|б\.у\.|бу)\b/i.test(fullText);
        return {
          ...item,
          canonicalName,
          brand,
          specs,
          perfScore: 0,
          valueScore: 0,
          matchType: specs.statsMatched ? "mbdb" : "none",
          condition: isUsed ? "used" : (item.condition || null)
        };
      });
    }
  };

  App.mbSpecs = {
    prefetchSpecs,
    getCachedMbSpec,
    resolveMbSpecs,
    matchesMbFeatureFilter,
    detectBrand,
    clearCache
  };
  App.mbNormalizer = mbNormalizer;
})((window.App = window.App || {}));
