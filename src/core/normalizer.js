(function (App) {
  "use strict";

  function buildAuditKey(item) {
    const descHead = String(item.description || "").slice(0, 80);
    return `audit:${item.id || item.url || item.title}::${item.price}::${descHead}`;
  }

  /**
   * Deterministic offline fallback audit for marketplace ads when no AI key is configured
   * or to supplement regex checks with bundle/multi-item/defect detection.
   */
  function heuristicAnalyzeListing(item, category) {
    const title = String(item.title || "");
    const desc = String(item.description || "");
    const text = `${title} ${desc}`;
    const drawbacks = [];
    let listingType = "single";
    let warningLevel = "none";
    let isTargetPart = true;
    let pcBundleOnly = false;
    let reason = "";

    // Wanted / buying ads
    if (/(?:^|[\s,(/])(\u043a\u0443\u043f\u043b\u044e|\u043a\u0443\u043f\u0438\u043c|\u043f\u043e\u043a\u0443\u043f\u0430\u0435\u043c|satyn\s*al)(?=$|[\s,.)/])/i.test(text)) {
      return { isTargetPart: false, listingType: "wanted", drawbacks: [], warningLevel: "none", pcBundleOnly: false, reason: "Buyer ad" };
    }
    // Service / repair ads
    if (/(?:^|[\s,(/])(\u0440\u0435\u043c\u043e\u043d\u0442|\u0443\u0441\u0442\u0430\u043d\u043e\u0432\u043a\u0430|yazmak|hyzmat)(?=$|[\s,.)/])/i.test(title)) {
      return { isTargetPart: false, listingType: "service", drawbacks: [], warningLevel: "none", pcBundleOnly: false, reason: "Service ad" };
    }

    // Multi-item catalog / "starting from" pricing
    const priceMentions = desc.match(/\b\d{2,5}\s*(?:\u043c\u0430\u043d\u0430\u0442|\u043c\u0430\u043d|\u043c\b|mnt|tmt)/gi) || [];
    if (
      /(manatdan\s*ba[\u015fs]lan|\u043e\u0442\s*\d+\s*\u043c|\u0446\u0435\u043d\u044b\s*\u043e\u0442|bahalar[^.\n]*ba[\u015fs]lan)/i.test(text) ||
      priceMentions.length >= 2
    ) {
      listingType = "multi_item";
      warningLevel = "danger";
      drawbacks.push("Multi-item / starting price");
      reason = "Multiple items or starting price in listing";
    }

    // Bundle (sold with motherboard / cooler / PC)
    if (
      /(\u043c\u0430\u0442\u0435\u0440\u0438\u043d\u0441\u043a|\u0441\u0438\u0441\u0442\u0435\u043c\u043d\u044b\u0439\s*\u0431\u043b\u043e\u043a|\u0432\s*\u0441\u0431\u043e\u0440\u0435|\u0441\u0431\u043e\u0440\u043a\u0430|motherboard|sborka|komplekt|\bplata\b|di[\u0148n]e\s*pk)/i.test(text)
    ) {
      pcBundleOnly = true;
      if (listingType === "single") listingType = "bundle";
      if (warningLevel === "none") warningLevel = "caution";
      drawbacks.push("Bundle w/ PC or mobo");
      if (!reason) reason = "Includes or requires bundle with other parts";
    }

    // Defects / condition issues
    if (/(\u043d\u0435\s*\u0440\u0430\u0431\u043e\u0442\u0430\u0435\u0442|\u043d\u0430\s*\u0437\u0430\u043f\u0447\u0430\u0441\u0442\u0438|\u0430\u0440\u0442\u0435\u0444\u0430\u043a\u0442|\u043f\u043e\u0434\s*\u0432\u043e\u0441\u0441\u0442\u0430\u043d\u043e\u0432\u043b\u0435\u043d\u0438\u0435|i[\u015fs]l[\u00e4a]nok|kemi\s*bar)/i.test(text)) {
      warningLevel = "danger";
      drawbacks.push("Defective / needs repair");
      if (!reason) reason = "Seller reports defect or non-working status";
    } else {
      if (/(\u0446\u0430\u0440\u0430\u043f|[\u00e7c]yzy[\u017ej]ak)/i.test(text)) {
        if (warningLevel === "none") warningLevel = "caution";
        drawbacks.push("Minor scratches");
      }
      if (/(\u0431\u0435\u0437\s*(\u0437\u0430\u0432\u043e\u0434\u0441\u043a\u043e\u0439\s*)?\u043a\u043e\u0440\u043e\u0431\u043a\u0438|karobka\s*\u00fdok)/i.test(text)) {
        if (warningLevel === "none") warningLevel = "caution";
        drawbacks.push("No box");
      }
      if (/(\u043c\u0430\u0439\u043d\u0438\u043d\u0433|mining)/i.test(text)) {
        if (warningLevel === "none") warningLevel = "caution";
        drawbacks.push("Mining history");
      }
    }

    const isUsed = /(\u0431\/\u0443|\bb\/u\b|\bused\b|ulanylan|\u0431\u0435\u0437\s*\u043a\u043e\u0440\u043e\u0431\u043a\u0438)/i.test(text);
    // Keep generic category items in target unless matched as unrelated part keyword without GPU/CPU cues
    if (category === "gpu" && /\b(cooler|ram|ddr[345]|ssd|nvme|hdd|psu|monitor)\b/i.test(title) && !/\b(rtx|gtx|rx|gt|radeon|geforce|video|wideokart)/i.test(title)) {
      isTargetPart = false;
      listingType = "other_part";
    }

    return {
      isTargetPart,
      listingType,
      canonicalName: null,
      condition: isUsed ? "used" : "new",
      pcBundleOnly,
      drawbacks,
      warningLevel,
      reason
    };
  }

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
      let cacheDirty = false;

      // Pass 0: Rich AI audit for multi-category / classifieds listings (e.g. TMCars)
      const auditMap = new Map();
      const uncachedRich = [];
      for (const item of listings) {
        if (!item.needsAiAnalysis) continue;
        const aKey = buildAuditKey(item);
        if (cache[aKey]) {
          auditMap.set(aKey, cache[aKey]);
        } else {
          uncachedRich.push({ cacheKey: aKey, title: item.title, price: item.price, description: item.description || "" });
        }
      }

      if (uncachedRich.length && App.aiPromptFeed?.analyzeListingsBatch && App.aiPromptFeed?.hasConfiguredEndpoint(geminiKey)) {
        const aiAudits = await App.aiPromptFeed.analyzeListingsBatch(uncachedRich, geminiKey, {
          benchmarks: bench,
          category
        });
        for (const [k, res] of aiAudits.entries()) {
          auditMap.set(k, res);
          cache[k] = res;
          cacheDirty = true;
        }
      }

      // Filter out non-target ads (wanted / service / unrelated PC parts) & stage remaining items
      const staged = [];
      for (const item of listings) {
        const aKey = item.needsAiAnalysis ? buildAuditKey(item) : null;
        const heuristic = item.needsAiAnalysis ? heuristicAnalyzeListing(item, category) : null;
        const audit = (aKey && auditMap.get(aKey)) || heuristic;

        if (item.needsAiFilter && audit && audit.isTargetPart === false) {
          continue;
        }

        let model = bench.matchRegex(item.title);
        let matchType = model ? "regex" : "none";
        let aiMeta = null;

        // Description regex match for single-part classifieds when title is generic (skip multi-item/bundle)
        if (!model && item.description && audit?.listingType !== "multi_item" && audit?.listingType !== "bundle") {
          model = bench.matchRegex(item.description);
          if (model) matchType = "regex";
        }

        // AI-resolved canonical model from rich audit
        if (!model && audit?.canonicalName) {
          model = byName.get(audit.canonicalName) || null;
          if (model) {
            matchType = "ai";
            aiMeta = { name: model.name, condition: audit.condition, pcBundleOnly: audit.pcBundleOnly };
          }
        }

        if (!model && cache[item.title]) {
          const entry = cache[item.title];
          const cachedName = typeof entry === "string" ? entry : entry.name;
          model = byName.get(cachedName) || null;
          if (model) {
            matchType = "ai";
            aiMeta = typeof entry === "object" ? entry : null;
          }
        }

        staged.push({ item, model, matchType, aiMeta, audit });
      }

      // Pass 2: batch remaining unmatched non-audited titles into AI Prompt Feed
      const unmatchedTitles = [
        ...new Set(staged.filter((s) => !s.model && !s.item.needsAiAnalysis).map((s) => s.item.title))
      ];

      if (unmatchedTitles.length && App.aiPromptFeed?.hasConfiguredEndpoint(geminiKey)) {
        const aiResults = await App.aiPromptFeed.resolveBatch(unmatchedTitles, geminiKey, {
          benchmarks: bench,
          category
        });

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
      }

      if (cacheDirty) writeCache(cache);

      // Resolve display name for unmatched CPUs so Technical City specs can still be fetched
      for (const s of staged) {
        if (!s.model && category === "cpu" && bench.extractCpuNameFromTitle) {
          s.extractedName = bench.extractCpuNameFromTitle(s.item.title) || null;
        }
      }

      // Prefetch & cache Technical City hardware specs for matched (or extracted) models
      const specTargets = new Map();
      for (const s of staged) {
        if (s.model) {
          specTargets.set(s.model.name, s.model);
        } else if (s.extractedName) {
          specTargets.set(s.extractedName, { name: s.extractedName, tcUrl: null });
        }
      }
      const uniqueModels = [...specTargets.values()];
      if (uniqueModels.length) {
        if (category === "cpu" && App.cpuSpecs?.prefetchSpecs) {
          await App.cpuSpecs.prefetchSpecs(uniqueModels);
        } else if (category === "gpu" && App.gpuSpecs?.prefetchSpecs) {
          await App.gpuSpecs.prefetchSpecs(uniqueModels);
        }
      }

      // Pass 3: compute scores, benchmark links, hardware specs, and risk flags
      return staged.map(({ item, model, extractedName, matchType, aiMeta, audit }) => {
        const perfScore = model ? model.score : 0;
        const singleCoreScore = model?.singleCoreScore ?? null;
        const multiCoreScore = model?.multiCoreScore ?? null;
        const unreliablePrice =
          audit?.listingType === "multi_item" ||
          audit?.listingType === "bundle" ||
          audit?.pcBundleOnly ||
          audit?.warningLevel === "danger";
        const valueMultiplier = category === "cpu" ? 1 : 1000;
        const valueScore = model && item.price > 0 && !unreliablePrice ? (perfScore / item.price) * valueMultiplier : 0;
        const resolvedName = model ? model.name : (extractedName || fallbackName);
        const resolvedBrand = model
          ? model.brand
          : (/intel/i.test(resolvedName) ? "Intel" : /amd/i.test(resolvedName) ? "AMD" : "Other");
        const specs = resolveSpecs ? resolveSpecs(model ? model.name : (extractedName || ""), item.title, perfScore, aiMeta) : null;

        return {
          ...item,
          canonicalName: resolvedName,
          brand: resolvedBrand,
          tcUrl: model ? (model.tcUrl || model.gbUrl || null) : null,
          gbUrl: model ? (model.gbUrl || null) : null,
          singleCoreScore,
          multiCoreScore,
          perfScore,
          valueScore,
          matchType,
          aiMeta,
          specs,
          condition: audit?.condition || aiMeta?.condition || null,
          pcBundleOnly: Boolean(audit?.pcBundleOnly || aiMeta?.pcBundleOnly),
          listingType: audit?.listingType || "single",
          drawbacks: audit?.drawbacks || [],
          warningLevel: audit?.warningLevel || "none",
          aiReason: audit?.reason || ""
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
