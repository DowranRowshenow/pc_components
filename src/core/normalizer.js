(function (App) {
  "use strict";

  const AI_CACHE_KEY = "gpu_ranker_ai_cache_v1";

  function readCache() {
    try {
      return JSON.parse(localStorage.getItem(AI_CACHE_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function writeCache(cache) {
    try {
      localStorage.setItem(AI_CACHE_KEY, JSON.stringify(cache));
    } catch {
      // Ignore quota errors
    }
  }

  async function normalizeListings(listings, geminiKey = "") {
    const cache = readCache();
    const byName = new Map(App.benchmarks.list.map((g) => [g.name, g]));

    // Pass 1: fast regex + localStorage AI cache
    const staged = listings.map((item) => {
      let gpu = App.benchmarks.matchRegex(item.title);
      let matchType = gpu ? "regex" : "none";
      let aiMeta = null;

      if (!gpu && cache[item.title]) {
        const entry = cache[item.title];
        const cachedName = typeof entry === "string" ? entry : entry.name;
        gpu = byName.get(cachedName) || null;
        if (gpu) {
          matchType = "ai";
          aiMeta = typeof entry === "object" ? entry : null;
        }
      }

      return { item, gpu, matchType, aiMeta };
    });

    // Pass 2: batch all remaining unmatched titles into AI Prompt Feed
    const unmatchedTitles = [
      ...new Set(staged.filter((s) => !s.gpu).map((s) => s.item.title))
    ];

    if (unmatchedTitles.length && App.aiPromptFeed?.hasConfiguredEndpoint(geminiKey)) {
      const aiResults = await App.aiPromptFeed.resolveBatch(unmatchedTitles, geminiKey);
      let cacheDirty = false;

      for (const s of staged) {
        if (s.gpu) continue;
        const hit = aiResults.get(s.item.title);
        if (hit?.gpu) {
          s.gpu = hit.gpu;
          s.matchType = "ai";
          s.aiMeta = {
            name: hit.gpu.name,
            vramGb: hit.vramGb,
            condition: hit.condition,
            pcBundleOnly: hit.pcBundleOnly,
            confidence: hit.confidence
          };
          cache[s.item.title] = s.aiMeta;
          cacheDirty = true;
        }
      }

      if (cacheDirty) writeCache(cache);
    }

    // Pass 3: compute scores, Technical City links, and GPU hardware specs
    return staged.map(({ item, gpu, matchType, aiMeta }) => {
      const perfScore = gpu ? gpu.score : 0;
      const valueScore = gpu && item.price > 0 ? (perfScore / item.price) * 1000 : 0;
      const specs = App.gpuSpecs
        ? App.gpuSpecs.resolveSpecs(gpu ? gpu.name : "", item.title, perfScore, aiMeta)
        : null;

      return {
        ...item,
        canonicalName: gpu ? gpu.name : "Unmatched GPU",
        brand: gpu ? gpu.brand : "Other",
        tcUrl: gpu ? gpu.tcUrl : null,
        perfScore,
        valueScore,
        matchType,
        aiMeta,
        specs
      };
    });
  }

  App.normalizer = {
    normalizeListings
  };
})((window.App = window.App || {}));
