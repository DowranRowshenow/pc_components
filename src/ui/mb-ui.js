(function (App) {
  "use strict";

  const $ = (id) => document.getElementById(id);

  /** Build Motherboard specification chips for a card. */
  function renderMbSpecChips(sp, esc) {
    if (!sp) return "";
    const parts = [];
    if (sp.socket) parts.push(`<span class="spec-chip chip-socket" title="Socket">🔌 ${esc(sp.socket)}</span>`);
    if (sp.chipset) parts.push(`<span class="spec-chip chip-vram" title="Chipset">🧩 ${esc(sp.chipset)}</span>`);
    if (sp.ddr) parts.push(`<span class="spec-chip chip-fp8" title="Memory Support">${esc(sp.ddr)}</span>`);
    if (sp.formFactor) parts.push(`<span class="spec-chip chip-arch" title="Form Factor">${esc(sp.formFactor)}</span>`);
    if (sp.wifi) parts.push(`<span class="spec-chip chip-dlss5" title="Built-in Wi-Fi">📶 Wi-Fi</span>`);
    if (sp.pcie5) parts.push(`<span class="spec-chip chip-fg" title="PCIe 5.0">⚡ PCIe 5.0</span>`);
    if (sp.maxRamGb) parts.push(`<span class="spec-chip chip-cores" title="Max Memory">${esc(sp.maxRamGb)} GB${sp.maxRamSpeed ? ` (${esc(sp.maxRamSpeed)})` : ""}</span>`);
    if (sp.m2Count) parts.push(`<span class="spec-chip chip-cache" title="M.2 Slots">${esc(sp.m2Count)}× M.2</span>`);
    if (sp.releaseYear) parts.push(`<span class="spec-chip chip-year" title="Release Year">📅 ${esc(sp.releaseYear)}</span>`);
    return parts.length ? `<div class="gpu-specs-row">${parts.join("")}</div>` : "";
  }

  function initMbTab() {
    const grid = $("mbGrid");
    if (!grid || !App.createListingsController || !App.mbBridgeManager || !App.mbNormalizer) return;

    const els = {
      btnFetch: $("btnMbFetch"),
      btnSyncTc: null,
      btnAiSummary: $("btnMbAiSummary"),
      status: $("mbStatus"),
      aiSummaryBox: $("mbAiSummaryBox"),
      sTotal: $("sMbTotal"),
      sMatched: $("sMbMatched"),
      sBest: $("sMbBest"),
      sAvg: $("sMbAvg"),
      searchInput: $("mbSearchInput"),
      filterBrand: $("mbFilterBrand"),
      filterClass: $("mbFilterSocket"),
      filterSource: $("mbFilterSource"),
      sortBy: $("mbSortBy"),
      filterFeature: $("mbFilterFeature"),
      matchedOnly: $("mbMatchedOnly"),
      statsMatchedOnly: null,
      priceMin: $("mbPriceMin"),
      priceMax: $("mbPriceMax"),
      grid
    };

    const ctrl = App.createListingsController({
      category: "mb",
      els,
      benchmarks: null,
      bridgeManager: App.mbBridgeManager,
      normalizer: App.mbNormalizer,
      getProxyBase: () => $("corsProxy")?.value || "",
      matchesClass: (item, cls) => cls === "all" || (item.specs?.socket || "") === cls,
      matchesFeature: (specs, feat) => App.mbSpecs?.matchesMbFeatureFilter(specs, feat) ?? true,
      renderSpecChips: renderMbSpecChips,
      renderExtraMetrics: null,
      emptyTitleKey: "mbEmptyTitle",
      emptyDescKey: "mbEmptyDesc",
      emptyFilteredKey: "mbEmptyFiltered"
    });

    ctrl.wireEvents();

    $("btnMbBridges")?.addEventListener("click", () => {
      App.openBridgeModal?.(App.mbBridgeManager, App.i18n.t("mbBridgeModalTitle"));
    });

    document.addEventListener("demo:load", () => {
      const demo = App.mbBridgeManager.getAllDemoDataAll();
      if (demo.length) ctrl.processListings(demo);
    });

    document.addEventListener("relay:ready", async () => {
      const cached = App.mbBridgeManager.loadFromStoreCache();
      if (cached?.items?.length) {
        ctrl.processListings(cached.items);
      } else {
        await ctrl.fetchActiveBridges();
      }
    });

    App.getLoadedMbListings = () => ctrl.getFilteredItems();
    App.mbController = ctrl;
    ctrl.render();
  }

  App.renderMbSpecChips = renderMbSpecChips;
  App.initMbTab = initMbTab;
})((window.App = window.App || {}));
