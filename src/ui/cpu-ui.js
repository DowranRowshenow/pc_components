(function (App) {
  "use strict";

  const $ = (id) => document.getElementById(id);

  /** Build CPU hardware specification chips for a card. */
  function renderCpuSpecChips(sp, esc) {
    if (!sp) return "";
    const parts = [];
    if (sp.cores) {
      parts.push(`<span class="spec-chip chip-vram" title="Cores / Threads">🧩 ${sp.cores}C / ${sp.threads}T</span>`);
    }
    if (sp.cpuClass === "server") {
      parts.push(`<span class="spec-chip chip-rt" title="Server / Workstation CPU">🗄 Server</span>`);
    }
    if (sp.socket && sp.socket !== "—") {
      parts.push(`<span class="spec-chip chip-socket" title="Socket">🔌 ${esc(sp.socket)}</span>`);
    }
    if (sp.arch && sp.arch !== "Unknown") {
      parts.push(`<span class="spec-chip chip-arch" title="Microarchitecture">${esc(sp.arch)}</span>`);
    }
    if (sp.ddr && sp.ddr !== "—") {
      const memText = sp.pcie && sp.pcie !== "—" ? `${sp.ddr} · ${sp.pcie}` : sp.ddr;
      parts.push(`<span class="spec-chip" title="Memory & PCIe support">${esc(memText)}</span>`);
    }
    if (sp.cacheL3) {
      const cacheCls = sp.isX3d || sp.cacheL3 >= 64 ? "spec-chip chip-dlss5" : "spec-chip";
      parts.push(`<span class="${cacheCls}" title="L3 Cache${sp.isX3d ? " (3D V-Cache)" : ""}">⚡ ${sp.cacheL3} MB L3</span>`);
    }
    if (sp.tdp) {
      parts.push(`<span class="spec-chip chip-rt" title="Base TDP">${sp.tdp}W</span>`);
    }
    if (sp.igpu) {
      parts.push(`<span class="spec-chip chip-fp8" title="${esc(sp.igpuNote || "Integrated Graphics")}">🖥 iGPU</span>`);
    }
    if (sp.releaseYear) {
      parts.push(`<span class="spec-chip" title="Release Year">📅 ${sp.releaseYear}</span>`);
    }
    return parts.length ? `<div class="gpu-specs-row">${parts.join("")}</div>` : "";
  }

  /** Build CPU extra feature score metric block. */
  function renderCpuExtraMetrics(sp, esc, i18n) {
    if (!sp || !sp.featureScore) return "";
    return `
      <div>
        <div class="metric-label">${esc(i18n.t("metricFeature"))}</div>
        <div class="metric-val accent">${sp.featureScore.toFixed(1)}</div>
      </div>`;
  }

  function initCpuTab() {
    const grid = $("cpuGrid");
    if (!grid || !App.createListingsController || !App.cpuBenchmarks || !App.cpuBridgeManager) return;

    const els = {
      btnFetch: $("btnCpuFetch"),
      btnSyncTc: $("btnCpuSyncTc"),
      btnAiSummary: $("btnCpuAiSummary"),
      status: $("cpuStatus"),
      aiSummaryBox: $("cpuAiSummaryBox"),
      sTotal: $("sCpuTotal"),
      sMatched: $("sCpuMatched"),
      sBest: $("sCpuBest"),
      sAvg: $("sCpuAvg"),
      searchInput: $("cpuSearchInput"),
      filterBrand: $("cpuFilterBrand"),
      filterSource: $("cpuFilterSource"),
      sortBy: $("cpuSortBy"),
      filterClass: $("cpuFilterClass"),
      filterFeature: $("cpuFilterFeature"),
      matchedOnly: $("cpuMatchedOnly"),
      statsMatchedOnly: $("cpuStatsMatchedOnly"),
      priceMin: $("cpuPriceMin"),
      priceMax: $("cpuPriceMax"),
      scoreMin: $("cpuScoreMin"),
      scoreMax: $("cpuScoreMax"),
      yearMin: $("cpuYearMin"),
      yearMax: $("cpuYearMax"),
      grid
    };

    const ctrl = App.createListingsController({
      category: "cpu",
      els,
      benchmarks: App.cpuBenchmarks,
      bridgeManager: App.cpuBridgeManager,
      normalizer: App.cpuNormalizer,
      getProxyBase: () => $("corsProxy")?.value || "",
      matchesClass: (item, cls) => cls === "all" || (item.specs?.cpuClass || "desktop") === cls,
      matchesFeature: (specs, feat) => App.cpuSpecs?.matchesCpuFeatureFilter(specs, feat) ?? true,
      renderSpecChips: renderCpuSpecChips,
      renderExtraMetrics: null,
      stripBrandPrefix: (name) => name.replace(/^(Intel Core|AMD)\s+/i, ""),
      emptyTitleKey: "cpuEmptyTitle",
      emptyDescKey: "cpuEmptyDesc",
      emptyFilteredKey: "cpuEmptyFiltered",
      onRenderBenchmarks: () => App.renderBenchmarksTab?.()
    });

    [els.priceMin, els.priceMax].filter(Boolean).forEach((el) => {
      el.addEventListener("input", () => ctrl.render());
    });

    ctrl.wireEvents();

    $("btnCpuBridges")?.addEventListener("click", () => {
      App.openBridgeModal?.(App.cpuBridgeManager, App.i18n.t("cpuBridgeModalTitle"));
    });

    document.addEventListener("demo:load", () => {
      const demo = App.cpuBridgeManager.getAllDemoDataAll();
      if (demo.length) ctrl.processListings(demo);
    });

    document.addEventListener("relay:ready", async () => {
      if (!App.cpuBenchmarks.isTechCityCached()) {
        await ctrl.syncTechCity(true);
      }
      const cached = App.cpuBridgeManager.loadFromStoreCache();
      if (cached?.items?.length) {
        ctrl.processListings(cached.items);
      } else {
        await ctrl.fetchActiveBridges();
      }
    });

    App.getLoadedCpuListings = () => ctrl.getFilteredItems();
    App.cpuController = ctrl;
    ctrl.render();
  }


  App.renderCpuSpecChips = renderCpuSpecChips;
  App.initCpuTab = initCpuTab;
})((window.App = window.App || {}));
