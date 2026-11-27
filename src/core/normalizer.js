(function (App) {
  "use strict";

  /**
   * Factory creating a 3-pass listing normalizer for a hardware category.
   */
  function createNormalizer({ cacheKey, getBenchmarks, resolveSpecs, category = "gpu", fallbackName = "Unmatched" }) {
    function readCache() {
      try {
        return JSON.parse(localStorage.getItem(cacheKey) || "{}");
      } catch {
        return {};
      }
    }

    function writeCache(cache) {
      try {
        localStorage.setItem(cacheKey, JSON.stringify(cache));
      } catch {
        // Ignore quota errors
      }
    }

    async function normalizeListings(listings, geminiKey = "") {
      const bench = getBenchmarks();
      const cache = readCache();
      const byName = new Map(bench.list.map((g) => [g.name, g]));

      // Pass 1: fast regex + localStorage AI cache
      const staged = listings.map((item) => {
        let model = bench.matchRegex(item.title);
        let matchType = model ? "regex" : "none";
        let aiMeta = null;

        if (!model && cache[item.title]) {
          const entry = cache[item.title];
          const cachedName = typeof entry === "string" ? entry : entry.name;
          model = byName.get(cachedName) || null;
          if (model) {
            matchType = "ai";
            aiMeta = typeof entry === "object" ? entry : null;
          }
        }

        return { item, model, matchType, aiMeta };
      });

      // Pass 2: batch all remaining unmatched titles into AI Prompt Feed
      const unmatchedTitles = [
        ...new Set(staged.filter((s) => !s.model).map((s) => s.item.title))
      ];

      if (unmatchedTitles.length && App.aiPromptFeed?.hasConfiguredEndpoint(geminiKey)) {
        const aiResults = await App.aiPromptFeed.resolveBatch(unmatchedTitles, geminiKey, {
          benchmarks: bench,
          category
        });
        let cacheDirty = false;

        for (const s of staged) {
          if (s.model) continue;
          const hit = aiResults.get(s.item.title);
          if (hit?.gpu) {
            s.model = hit.gpu;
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

      // Pass 3: compute scores, Technical City links, and hardware specs
      return staged.map(({ item, model, matchType, aiMeta }) => {
        const perfScore = model ? model.score : 0;
        const valueScore = model && item.price > 0 ? (perfScore / item.price) * 1000 : 0;
        const specs = resolveSpecs ? resolveSpecs(model ? model.name : "", item.title, perfScore, aiMeta) : null;

        return {
          ...item,
          canonicalName: model ? model.name : fallbackName,
          brand: model ? model.brand : "Other",
          tcUrl: model ? model.tcUrl : null,
          perfScore,
          valueScore,
          matchType,
          aiMeta,
          specs
        };
      });
    }

    return { normalizeListings };
  }

  App.createNormalizer = createNormalizer;

  App.normalizer = createNormalizer({
    cacheKey: "gpu_ranker_ai_cache_v1",
    getBenchmarks: () => App.benchmarks,
    resolveSpecs: (name, title, score, aiMeta) =>
      App.gpuSpecs ? App.gpuSpecs.resolveSpecs(name, title, score, aiMeta) : null,
    category: "gpu",
    fallbackName: "Unmatched GPU"
  });

  App.cpuNormalizer = createNormalizer({
    cacheKey: "cpu_ranker_ai_cache_v1",
    getBenchmarks: () => App.cpuBenchmarks,
    resolveSpecs: (name, title, score) =>
      App.cpuSpecs ? App.cpuSpecs.resolveCpuSpecs(name, title, score) : null,
    category: "cpu",
    fallbackName: "Unmatched CPU"
  });
})((window.App = window.App || {}));
