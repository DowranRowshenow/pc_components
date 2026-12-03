(function (App) {
  "use strict";

  const $ = (id) => document.getElementById(id);

  /** Build GPU hardware specification chips for a card. */
  function renderGpuSpecChips(sp, esc) {
    if (!sp) return "";
    return `
      <div class="gpu-specs-row">
        ${sp.vramDisplay && sp.vramDisplay !== "—" ? `<span class="spec-chip chip-vram" title="Video Memory">💾 ${esc(sp.vramDisplay)}</span>` : ""}
        <span class="spec-chip chip-arch" title="GPU Architecture">${esc(sp.arch)}</span>
        ${sp.hasDlss5
        ? `<span class="spec-chip chip-dlss5" title="${esc(sp.dlss)}">⚡ ${esc(sp.dlss)}</span>`
        : sp.hasDlss || (!sp.hasDlss && sp.dlss && sp.dlss !== "—")
          ? `<span class="spec-chip" title="${esc(sp.dlss)}">${esc(sp.dlss)}</span>`
          : ""}
        ${sp.hasFrameGen ? `<span class="spec-chip chip-fg" title="Frame Generation">${esc(sp.frameGen)}</span>` : ""}
        ${sp.hasRt ? `<span class="spec-chip chip-rt" title="${esc(sp.rtGen)}">${esc(sp.rtGen)}</span>` : ""}
        ${sp.fp8Native ? `<span class="spec-chip chip-fp8" title="${esc(sp.fp8)}">🧠 ${esc(sp.fp8Short)}</span>` : ""}
        ${sp.releaseYear ? `<span class="spec-chip" title="Release Year">📅 ${sp.releaseYear}</span>` : ""}
      </div>`;
  }

  /** Build GPU extra metrics (RT score & Feature score). */
  function renderGpuExtraMetrics(sp, esc, i18n) {
    if (!sp) return "";
    const rtMetric = sp.hasRt && sp.rtScore > 0 ? `
      <div>
        <div class="metric-label">${esc(i18n.t("metricRt"))}</div>
        <div class="metric-val amber">${sp.rtScore.toFixed(1)}</div>
      </div>` : "";
    const featMetric = sp.featureScore > 0 ? `
      <div>
        <div class="metric-label">${esc(i18n.t("metricFeature"))}</div>
        <div class="metric-val accent">${sp.featureScore.toFixed(1)}</div>
      </div>` : "";
    return rtMetric + featMetric;
  }

  function initGpuTab() {
    const grid = $("grid");
    if (!grid || !App.createListingsController || !App.benchmarks || !App.bridgeManager) return;

    const els = {
      btnFetch: $("btnFetch"),
      btnSyncTc: $("btnSyncTc"),
      btnAiSummary: $("btnAiSummary"),
      status: $("status"),
      aiSummaryBox: $("aiSummaryBox"),
      sTotal: $("sTotal"),
      sMatched: $("sMatched"),
      sBest: $("sBest"),
      sAvg: $("sAvg"),
      searchInput: $("searchInput"),
      filterBrand: $("filterBrand"),
      filterSource: $("filterSource"),
      sortBy: $("sortBy"),
      filterFeature: $("filterFeature"),
      matchedOnly: $("matchedOnly"),
      statsMatchedOnly: $("statsMatchedOnly"),
      priceMin: $("priceMin"),
      priceMax: $("priceMax"),
      scoreMin: $("scoreMin"),
      scoreMax: $("scoreMax"),
      yearMin: $("yearMin"),
      yearMax: $("yearMax"),
      grid
    };

    const ctrl = App.createListingsController({
      category: "gpu",
      els,
      benchmarks: App.benchmarks,
      bridgeManager: App.bridgeManager,
      normalizer: App.normalizer,
      getProxyBase: () => $("corsProxy")?.value || "",
      matchesFeature: (specs, feat) => App.gpuSpecs?.matchesFeatureFilter(specs, feat) ?? true,
      renderSpecChips: (sp) => renderGpuSpecChips(sp, App.uiHelpers.esc),
      renderExtraMetrics: renderGpuExtraMetrics,
      stripBrandPrefix: (name) => name.replace(/^(NVIDIA GeForce|AMD Radeon)\s+/i, ""),
      onRenderBenchmarks: () => App.renderBenchmarksTab?.()
    });

    ctrl.wireEvents();

    $("btnBridges")?.addEventListener("click", () => {
      App.openBridgeModal?.(App.bridgeManager, App.i18n.t("bridgeModalTitle"));
    });

    document.addEventListener("demo:load", () => {
      const demo = App.bridgeManager.getAllDemoDataAll();
      if (demo.length) ctrl.processListings(demo);
    });

    document.addEventListener("relay:ready", async () => {
      if (!App.benchmarks.isTechCityCached()) {
        await ctrl.syncTechCity(true);
      }
      const storeCache = App.bridgeManager.loadFromStoreCache();
      if (storeCache?.items?.length) {
        ctrl.processListings(storeCache.items);
      } else {
        await ctrl.fetchActiveBridges();
      }
    });

    App.getLoadedListings = () => ctrl.getFilteredItems();
    App.gpuController = ctrl;
    ctrl.render();
  }

  App.renderGpuSpecChips = renderGpuSpecChips;
  App.initGpuTab = initGpuTab;
})((window.App = window.App || {}));
