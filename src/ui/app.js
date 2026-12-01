(function (App) {
  "use strict";

  const { i18n, theme, bridgeManager, normalizer, benchmarks } = App;
  const { esc } = App.uiHelpers;

  // ─── Element refs ──────────────────────────────────────────────────────────
  const $ = (id) => document.getElementById(id);
  const els = {
    themeBtn: $("btnTheme"),
    langSelect: $("langSelect"),
    btnSettings: $("btnSettings"),
    btnFetch: $("btnFetch"),
    btnSyncTc: $("btnSyncTc"),
    btnAiSummary: $("btnAiSummary"),
    btnBridges: $("btnBridges"),
    btnDemo: $("btnDemo"),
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
    grid: $("grid"),
    // Bridge modal
    bridgeModal: $("bridgeModal"),
    bridgeModalTitle: $("bridgeModalTitle"),
    bridgeList: $("bridgeList"),
    bridgeTestProxy: $("bridgeTestProxy"),
    btnCloseBridge: $("btnCloseBridge"),
    // Settings modal
    settingsModal: $("settingsModal"),
    corsProxy: $("corsProxy"),
    aiEndpointList: $("aiEndpointList"),
    btnAddEndpoint: $("btnAddEndpoint"),
    btnCloseSettings: $("btnCloseSettings"),
    btnSaveSettings: $("btnSaveSettings"),
    btnClearTcCache: $("btnClearTcCache"),
    btnClearStoreCache: $("btnClearStoreCache"),
    btnClearAiCache: $("btnClearAiCache"),
    btnClearChatSettings: $("btnClearChatSettings"),
    cacheInfo: $("cacheInfo"),
    relayBanner: $("relayBanner"),
    // Benchmarks tab
    tcCategory: $("tcCategory"),
    tcSearch: $("tcSearch"),
    tcFilterBrand: $("tcFilterBrand"),
    tcFilterClass: $("tcFilterClass"),
    tcCacheInfo: $("tcCacheInfo"),
    tcGrid: $("tcGrid"),
    // AI Usage tab
    btnResetAiUsage: $("btnResetAiUsage"),
    aiUsageStats: $("aiUsageStats"),
    aiQuotaBars: $("aiQuotaBars"),
    aiHistoryList: $("aiHistoryList")
  };

  let relayActive = false;

  // ─── Proxy helper (always reads current select value) ─────────────────────
  function proxyBase() { return els.corsProxy.value; }

  // ─── Theme ────────────────────────────────────────────────────────────────
  function syncThemeBtn() {
    els.themeBtn.textContent = theme.getTheme() === "dark" ? "☀️" : "🌙";
  }
  els.themeBtn.addEventListener("click", () => { theme.toggleTheme(); syncThemeBtn(); });

  // ─── Tabs ─────────────────────────────────────────────────────────────────
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
      if (btn.dataset.tab === "benchmarks") renderBenchmarksTab();
      if (btn.dataset.tab === "ai") renderAiUsageTab();
      App.renderChatTab?.();
    });
  });

  // ─── GPU Spec Chips & Extra Metrics ───────────────────────────────────────
  function renderGpuSpecChips(sp) {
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
      </div>`;
  }

  function renderGpuExtraMetrics(sp) {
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

  const gpuCtrl = App.createListingsController({
    category: "gpu",
    els,
    benchmarks,
    bridgeManager,
    normalizer,
    getProxyBase: proxyBase,
    matchesFeature: (specs, feat) => App.gpuSpecs?.matchesFeatureFilter(specs, feat) ?? true,
    renderSpecChips: renderGpuSpecChips,
    renderExtraMetrics: renderGpuExtraMetrics,
    stripBrandPrefix: (name) => name.replace(/^(NVIDIA GeForce|AMD Radeon)\s+/i, ""),
    onRenderBenchmarks: renderBenchmarksTab
  });
  gpuCtrl.wireEvents();
  App.getLoadedListings = () => gpuCtrl.getFilteredItems();

  // ─── Render Benchmarks tab (GPUs & CPUs) ──────────────────────────────────
  function syncBenchmarkBrandOptions(cat) {
    if (!els.tcFilterBrand) return;
    const cur = els.tcFilterBrand.value;
    const brands = cat === "cpu" ? ["Intel", "AMD"] : ["NVIDIA", "AMD"];
    els.tcFilterBrand.innerHTML =
      `<option value="all">${esc(i18n.t("filterAllBrands"))}</option>` +
      brands.map((b) => `<option value="${b}">${b}</option>`).join("");
    if (brands.includes(cur)) els.tcFilterBrand.value = cur;
  }

  function renderBenchmarksTab() {
    const cat = els.tcCategory?.value || "gpu";
    const activeBench = cat === "cpu" && App.cpuBenchmarks ? App.cpuBenchmarks : benchmarks;
    syncBenchmarkBrandOptions(cat);
    if (els.tcFilterClass) {
      els.tcFilterClass.style.display = cat === "cpu" ? "" : "none";
    }

    const q = els.tcSearch.value.trim().toLowerCase();
    const brand = els.tcFilterBrand.value;
    const cpuClass = cat === "cpu" && els.tcFilterClass ? els.tcFilterClass.value : "all";
    const list = activeBench.list.filter((g) => {
      if (brand !== "all" && g.brand !== brand) return false;
      if (cpuClass !== "all" && (g.cpuClass || "desktop") !== cpuClass) return false;
      if (q && !g.name.toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => b.score - a.score);

    const ts = activeBench.cacheTimestamp();
    const syncHint = cat === "cpu" ? "Sync Geekbench (CPU)" : "Sync Technical City";
    els.tcCacheInfo.innerHTML = ts
      ? `${i18n.t("cacheFrom")}: <span>${new Date(ts).toLocaleString()}</span> (${list.length} ${i18n.t("cacheModels")})`
      : `Not cached — click ${syncHint} (${list.length} ${i18n.t("cacheModels")})`;

    if (!list.length) {
      els.tcGrid.innerHTML = `<div class="empty" style="grid-column:1/-1"><p>${esc(i18n.t("emptyFiltered"))}</p></div>`;
      return;
    }

    const maxScore = list[0]?.score || 100;
    els.tcGrid.innerHTML = list.map((g) => {
      const brandCls = (g.brand === "NVIDIA" || g.brand === "Intel") ? "nvidia" : g.brand === "AMD" ? "amd" : "other";
      let chipsHtml = "";
      if (cat === "cpu" && App.cpuSpecs && App.renderCpuSpecChips) {
        const sp = App.cpuSpecs.resolveCpuSpecs(g.name, g.name, g.score);
        const coreScoreChips = [
          g.singleCoreScore ? `<span class="spec-chip chip-fp8" title="Geekbench Single-Core">1C: ${g.singleCoreScore.toLocaleString()}</span>` : "",
          g.multiCoreScore ? `<span class="spec-chip chip-fg" title="Geekbench Multi-Core">MC: ${g.multiCoreScore.toLocaleString()}</span>` : ""
        ].filter(Boolean).join("");
        const specChips = App.renderCpuSpecChips(sp, esc);
        chipsHtml = coreScoreChips
          ? `<div class="gpu-specs-row tc-spec-row">${coreScoreChips}</div>${specChips}`
          : specChips;
      } else if (App.gpuSpecs) {
        const sp = App.gpuSpecs.resolveSpecs(g.name, g.name, g.score, null);
        const chips = [
          sp.vramDisplay && sp.vramDisplay !== "—" ? `<span class="spec-chip chip-vram">💾 ${esc(sp.vramDisplay)}</span>` : "",
          sp.hasDlss5 ? `<span class="spec-chip chip-dlss5">⚡ ${esc(sp.dlss)}</span>` : (sp.hasDlss || sp.dlss !== "—" ? `<span class="spec-chip">${esc(sp.dlss)}</span>` : ""),
          sp.hasFrameGen ? `<span class="spec-chip chip-fg">${esc(sp.frameGen)}</span>` : "",
          sp.hasRt ? `<span class="spec-chip chip-rt">${esc(sp.rtGen)}</span>` : "",
          sp.fp8Native ? `<span class="spec-chip chip-fp8">🧠 ${esc(sp.fp8Short)}</span>` : ""
        ].filter(Boolean).join("");
        if (chips) chipsHtml = `<div class="gpu-specs-row tc-spec-row">${chips}</div>`;
      }
      const scoreText = cat === "cpu" ? Math.round(g.score).toLocaleString() : g.score.toFixed(1);
      const benchHref = cat === "cpu" ? (g.gbUrl || g.tcUrl || "https://browser.geekbench.com/processor-benchmarks") : g.tcUrl;
      const benchLinkText = cat === "cpu" ? "View on Geekbench ↗" : "View on Technical City ↗";
      return `
        <div class="tc-card">
          <div class="tc-card-top">
            <div>
              <div class="tc-name">${esc(g.name)}</div>
              <span class="tc-brand ${brandCls}">${esc(g.brand)}</span>
            </div>
            <div class="tc-score" title="${cat === "cpu" ? "Amdahl Gaming Score" : "Performance Score"}">${scoreText}</div>
          </div>
          <div class="tc-bar-bg">
            <div class="tc-bar" style="width:${Math.round((g.score / maxScore) * 100)}%"></div>
          </div>
          ${chipsHtml}
          <div class="tc-footer">
            <a class="link" style="font-size:.78rem" href="${esc(benchHref)}" target="_blank" rel="noopener">${benchLinkText}</a>
          </div>
        </div>`;
    }).join("");
  }
  App.renderBenchmarksTab = renderBenchmarksTab;

  // ─── Bridge Manager modal (shared for GPU & CPU managers) ─────────────────
  function openBridgeModal(manager = bridgeManager, titleText = null) {
    if (els.bridgeModalTitle) {
      els.bridgeModalTitle.textContent = titleText || i18n.t("bridgeModalTitle");
    }
    const list = manager.getAll();
    els.bridgeList.innerHTML = list.map((b) => `
      <div class="bridge-row" data-bid="${esc(b.id)}">
        <input type="checkbox" class="b-enable" ${b.enabled ? "checked" : ""} />
        <span class="bridge-name">${esc(b.name)}</span>
        <input type="url" class="b-url" value="${esc(b.url)}" placeholder="https://..." />
        <button class="btn btn-secondary btn-sm b-test">${esc(i18n.t("bridgeTest"))}</button>
        <div class="bridge-status" id="bst-${esc(b.id)}"></div>
      </div>`).join("");

    els.bridgeList.querySelectorAll(".bridge-row").forEach((row) => {
      const id = row.dataset.bid;
      const bridgeObj = manager.getById(id);
      const chk = row.querySelector(".b-enable");
      const url = row.querySelector(".b-url");
      const tst = row.querySelector(".b-test");
      const st = row.querySelector(".bridge-status");
      chk.addEventListener("change", () => manager.updateBridge(id, { enabled: chk.checked }));
      url.addEventListener("change", () => manager.updateBridge(id, { url: url.value.trim() }));
      tst.addEventListener("click", async () => {
        tst.disabled = true;
        st.textContent = "Testing…";
        const proxy = els.bridgeTestProxy.value;
        const res = await manager.testConnection(id, proxy);
        const label = bridgeObj?.name || id;
        st.textContent = res.ok
          ? i18n.t("statusConnOk", { name: label, code: res.code })
          : i18n.t("statusConnFail", { name: label, error: res.error });
        st.style.color = res.ok ? "var(--green)" : "var(--red)";
        tst.disabled = false;
      });
    });

    els.bridgeModal.classList.add("open");
  }
  App.openBridgeModal = openBridgeModal;

  // ─── Settings modal ───────────────────────────────────────────────────────
  document.querySelectorAll(".settings-nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".settings-nav-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".settings-pane").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById("spane-" + btn.dataset.spane)?.classList.add("active");
    });
  });

  function updateCacheInfo() {
    const tcTs = benchmarks.cacheTimestamp();
    const cpuTcTs = App.cpuBenchmarks?.cacheTimestamp();
    const storeCached = bridgeManager.loadFromStoreCache();
    const cpuStoreCached = App.cpuBridgeManager?.loadFromStoreCache();
    const chatStats = App.aiChat?.getCacheStats();

    const tcEl = $("cacheTcStatus");
    if (tcEl) {
      tcEl.textContent = [
        `GPU (TechCity): ${tcTs ? new Date(tcTs).toLocaleString() : "Not cached"}`,
        `CPU (Geekbench): ${cpuTcTs ? new Date(cpuTcTs).toLocaleString() : "Not cached"}`
      ].join(" · ");
    }
    const storeEl = $("cacheStoreStatus");
    if (storeEl) {
      storeEl.textContent = [
        `GPU: ${storeCached ? `${storeCached.items.length} items` : "Empty"}`,
        `CPU: ${cpuStoreCached ? `${cpuStoreCached.items.length} items` : "Empty"}`
      ].join(" · ");
    }
    const chatEl = $("cacheChatStatus");
    if (chatEl && chatStats) {
      chatEl.textContent = `${chatStats.chatCount} chats · ${chatStats.nodeCount} cached nodes`;
    }
    const relayEl = $("settingsRelayStatus");
    if (relayEl) {
      relayEl.textContent = relayActive
        ? "● Local Relay Connected (http://localhost:8787)"
        : "○ Local Relay Offline — run launch_webview.bat for live scraping";
      relayEl.style.color = relayActive ? "var(--green)" : "var(--amber)";
    }
  }

  els.btnClearTcCache.addEventListener("click", () => {
    benchmarks.clearCache?.();
    App.cpuBenchmarks?.clearCache?.();
    App.cpuSpecs?.clearCache?.();
    App.gpuSpecs?.clearCache?.();
    fetch("/api/benchmarks/cpu/geekbench", { method: "DELETE" }).catch(() => {});
    fetch("/api/specs", { method: "DELETE" }).catch(() => {});
    renderBenchmarksTab();
    gpuCtrl.setStatus("Benchmark caches cleared.", "ok");
    updateCacheInfo();
  });
  els.btnClearStoreCache.addEventListener("click", () => {
    localStorage.removeItem("gpu_ranker_store_cache_v1");
    localStorage.removeItem("cpu_ranker_store_cache_v1");
    gpuCtrl.setStatus("Store caches cleared.", "ok"); updateCacheInfo();
  });
  els.btnClearAiCache.addEventListener("click", () => {
    localStorage.removeItem("gpu_ranker_ai_cache_v1");
    localStorage.removeItem("cpu_ranker_ai_cache_v1");
    gpuCtrl.setStatus("AI title caches cleared.", "ok");
  });
  els.btnClearChatSettings?.addEventListener("click", () => {
    App.aiChat?.clearCache();
    gpuCtrl.setStatus("AI chat tree cache cleared.", "ok"); updateCacheInfo();
  });

  // ─── AI Providers & Multi-Endpoint Settings UI ────────────────────────────
  function renderAiEndpoints() {
    const feed = App.aiPromptFeed;
    if (!feed) return;
    const eps = feed.getEndpoints();
    const activeId = feed.getActiveEndpointId();
    const providers = Object.values(feed.PROVIDERS);

    els.aiEndpointList.innerHTML = eps.map((ep) => {
      const prov = feed.PROVIDERS[ep.provider] || providers[0];
      const modelOptions = [...new Set([ep.model, ...(prov?.models || [])])];
      const isActive = ep.id === activeId;
      return `
        <div class="ep-card ${isActive ? "active-ep" : ""}" data-ep-id="${esc(ep.id)}">
          <div class="ep-head">
            <label class="ep-primary-pill" title="Primary active endpoint">
              <input type="radio" name="activeEp" class="ep-active" ${isActive ? "checked" : ""} />
              <span>${isActive ? "★ Primary" : "Primary"}</span>
            </label>
            <label class="ep-enable-pill" title="Enable / allow failover">
              <input type="checkbox" class="ep-enable" ${ep.enabled !== false ? "checked" : ""} />
              <span>Enabled</span>
            </label>
            <input type="text" class="ep-label" value="${esc(ep.label)}" placeholder="Endpoint label" />
            <select class="ep-provider" style="width:auto">
              ${providers.map((p) => `<option value="${esc(p.id)}" ${p.id === ep.provider ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
            </select>
            <button type="button" class="btn btn-ghost btn-sm ep-delete" title="Delete endpoint">🗑</button>
          </div>
          <div class="ep-grid">
            <div class="field">
              <label>Model</label>
              <input type="text" class="ep-model" list="models-${esc(ep.id)}" value="${esc(ep.model)}" placeholder="gemini-flash-latest" />
              <datalist id="models-${esc(ep.id)}">
                ${modelOptions.map((m) => `<option value="${esc(m)}"></option>`).join("")}
              </datalist>
            </div>
            <div class="field">
              <label>API Key</label>
              <div class="ep-key-wrap">
                <input type="password" class="ep-key" value="${esc(ep.apiKey || "")}" placeholder="AIza..." autocomplete="off" />
                <button type="button" class="ep-key-eye" title="Show / Hide API Key">👁</button>
              </div>
            </div>
          </div>
          <div class="field">
            <label>Endpoint Base URL</label>
            <input type="url" class="ep-url" value="${esc(ep.baseUrl)}" placeholder="https://generativelanguage.googleapis.com/v1beta" />
          </div>
          <div class="ep-actions">
            <button type="button" class="btn btn-secondary btn-sm ep-fetch-models">Fetch Models</button>
            <button type="button" class="btn btn-secondary btn-sm ep-test">⚡ Test</button>
            <span class="ep-status"></span>
          </div>
        </div>`;
    }).join("");

    els.aiEndpointList.querySelectorAll(".ep-card").forEach((card) => {
      const id = card.dataset.epId;
      const statusEl = card.querySelector(".ep-status");
      const getVal = (sel) => card.querySelector(sel).value.trim();

      card.querySelector(".ep-active").addEventListener("change", () => {
        feed.setActiveEndpoint(id);
        renderAiEndpoints();
      });
      card.querySelector(".ep-enable").addEventListener("change", (e) => {
        feed.updateEndpoint(id, { enabled: e.target.checked });
      });
      card.querySelector(".ep-label").addEventListener("change", () => feed.updateEndpoint(id, { label: getVal(".ep-label") }));
      card.querySelector(".ep-provider").addEventListener("change", () => {
        const provId = getVal(".ep-provider");
        const prov = feed.PROVIDERS[provId];
        feed.updateEndpoint(id, { provider: provId, baseUrl: prov.defaultBaseUrl, model: prov.defaultModel });
        renderAiEndpoints();
      });
      card.querySelector(".ep-model").addEventListener("change", () => feed.updateEndpoint(id, { model: getVal(".ep-model") }));
      const keyInput = card.querySelector(".ep-key");
      keyInput.addEventListener("change", () => feed.updateEndpoint(id, { apiKey: getVal(".ep-key") }));
      card.querySelector(".ep-key-eye")?.addEventListener("click", () => {
        keyInput.type = keyInput.type === "password" ? "text" : "password";
      });
      card.querySelector(".ep-url").addEventListener("change", () => feed.updateEndpoint(id, { baseUrl: getVal(".ep-url") }));

      card.querySelector(".ep-fetch-models").addEventListener("click", async () => {
        const key = getVal(".ep-key");
        if (!key) { statusEl.textContent = "Enter API key first."; statusEl.style.color = "var(--red)"; return; }
        statusEl.textContent = "Loading models…"; statusEl.style.color = "var(--muted)";
        try {
          const models = await feed.fetchProviderModels(getVal(".ep-provider"), getVal(".ep-url"), key);
          card.querySelector(`#models-${id}`).innerHTML = models.map((m) => `<option value="${esc(m)}"></option>`).join("");
          statusEl.textContent = `Loaded ${models.length} models`;
          statusEl.style.color = "var(--green)";
        } catch (err) {
          statusEl.textContent = `Failed: ${err.message}`;
          statusEl.style.color = "var(--red)";
        }
      });

      card.querySelector(".ep-test").addEventListener("click", async () => {
        feed.updateEndpoint(id, {
          provider: getVal(".ep-provider"),
          model: getVal(".ep-model"),
          apiKey: getVal(".ep-key"),
          baseUrl: getVal(".ep-url")
        });
        statusEl.textContent = "Testing…"; statusEl.style.color = "var(--muted)";
        try {
          await feed.testEndpoint(id);
          statusEl.textContent = "✓ Connected";
          statusEl.style.color = "var(--green)";
        } catch (err) {
          statusEl.textContent = `✕ ${err.message}`;
          statusEl.style.color = "var(--red)";
        }
      });

      card.querySelector(".ep-delete").addEventListener("click", () => {
        feed.removeEndpoint(id);
        renderAiEndpoints();
      });
    });
  }

  // ─── AI Usage Tab ─────────────────────────────────────────────────────────
  function renderAiUsageTab() {
    if (!App.aiPromptFeed) return;
    const stats = App.aiPromptFeed.getUsageStats();

    els.aiUsageStats.innerHTML = `
      <div class="stat hi">
        <div class="stat-label">${esc(i18n.t("aiRequestsToday"))}</div>
        <div class="stat-value">${stats.usedRpd.toLocaleString()} / ${stats.freeRpdLimit.toLocaleString()}</div>
      </div>
      <div class="stat">
        <div class="stat-label">${esc(i18n.t("aiRequestsMinute"))}</div>
        <div class="stat-value">${stats.usedRpm.toLocaleString()} / ${stats.freeRpmLimit.toLocaleString()}</div>
      </div>
      <div class="stat">
        <div class="stat-label">${esc(i18n.t("aiTokensMinute"))}</div>
        <div class="stat-value">${stats.usedTpm.toLocaleString()} / ${stats.freeTpmLimit.toLocaleString()}</div>
      </div>
      <div class="stat">
        <div class="stat-label">${esc(i18n.t("aiUsedTokens"))}</div>
        <div class="stat-value">${stats.todayTokens.toLocaleString()}</div>
      </div>`;

    const renderBar = (label, remaining, limit, pct) => {
      const pctStr = pct.toFixed(1);
      return `
        <div class="quota-row">
          <div class="quota-head">
            <span>${esc(label)}: ${remaining.toLocaleString()} / ${limit.toLocaleString()}</span>
            <span>${pctStr}% left</span>
          </div>
          <div class="quota-bar-bg"><div class="quota-bar-fill" style="width:${pctStr}%"></div></div>
        </div>`;
    };

    els.aiQuotaBars.innerHTML =
      renderBar(i18n.t("aiRemainingRpd"), stats.remainingRpd, stats.freeRpdLimit, stats.remainingRpdPct) +
      renderBar(i18n.t("aiRemainingRpm"), stats.remainingRpm, stats.freeRpmLimit, stats.remainingRpmPct) +
      renderBar(i18n.t("aiRemainingTpm"), stats.remainingTpm, stats.freeTpmLimit, stats.remainingTpmPct) +
      `<p class="quota-note">
        Free Tier limits (Gemini API does not expose account balance directly; usage is tracked client-side from API <code>usageMetadata</code>).
        All-time: ${stats.totalCalls.toLocaleString()} requests, ${stats.totalTokens.toLocaleString()} total tokens
        (${stats.totalPrompt.toLocaleString()} prompt · ${stats.totalOutput.toLocaleString()} output).
      </p>`;

    if (!stats.history.length) {
      els.aiHistoryList.innerHTML = `<p style="font-size:.84rem;color:var(--muted)">No Gemini API calls recorded yet.</p>`;
      return;
    }

    els.aiHistoryList.innerHTML = stats.history.slice(0, 40).map((h) => `
      <div class="ai-log-item">
        <span>${new Date(h.ts).toLocaleString()}</span>
        <span><b>${esc(h.action)}</b></span>
        <span>${esc(h.model)} · ${h.ok ? "✓ OK" : "✕ Error"}</span>
        <span class="ai-log-tokens">${h.totalTokens.toLocaleString()} tok (${h.promptTokens}↑ / ${h.outputTokens}↓)</span>
      </div>`).join("");
  }

  // ─── Event wiring ─────────────────────────────────────────────────────────
  els.langSelect.addEventListener("change", (e) => i18n.setLanguage(e.target.value));
  document.addEventListener("i18n:changed", () => { renderBenchmarksTab(); renderAiUsageTab(); });
  document.addEventListener("ai:usage-updated", renderAiUsageTab);

  els.btnDemo.addEventListener("click", () => {
    els.settingsModal.classList.remove("open");
    gpuCtrl.processListings(bridgeManager.getAllDemoDataAll());
    document.dispatchEvent(new CustomEvent("demo:load"));
  });
  els.btnResetAiUsage.addEventListener("click", () => App.aiPromptFeed.clearUsage());

  els.btnBridges.addEventListener("click", () => openBridgeModal(bridgeManager, i18n.t("bridgeModalTitle")));
  els.btnCloseBridge.addEventListener("click", () => els.bridgeModal.classList.remove("open"));

  els.btnAddEndpoint.addEventListener("click", () => {
    const ep = App.aiPromptFeed.addEndpoint({ provider: "gemini", model: "gemini-flash-latest" });
    App.aiPromptFeed.setActiveEndpoint(ep.id);
    renderAiEndpoints();
  });

  els.btnSettings.addEventListener("click", () => { updateCacheInfo(); renderAiEndpoints(); els.settingsModal.classList.add("open"); });
  els.btnCloseSettings.addEventListener("click", () => els.settingsModal.classList.remove("open"));
  els.btnSaveSettings.addEventListener("click", () => {
    localStorage.setItem("gpu_ranker_proxy", els.corsProxy.value);
    els.settingsModal.classList.remove("open");
    gpuCtrl.hideStatus();
  });

  [els.tcCategory, els.tcSearch, els.tcFilterBrand, els.tcFilterClass].filter(Boolean).forEach((el) => {
    el.addEventListener("input", renderBenchmarksTab);
    el.addEventListener("change", renderBenchmarksTab);
  });

  // Close modals on backdrop click
  [els.bridgeModal, els.settingsModal].forEach((m) => {
    m.addEventListener("click", (e) => { if (e.target === m) m.classList.remove("open"); });
  });

  // ─── Init ─────────────────────────────────────────────────────────────────
  async function init() {
    theme.applyTheme(theme.getTheme());
    syncThemeBtn();
    els.langSelect.value = i18n.getLang();
    await i18n.setLanguage(i18n.getLang());

    const savedProxy = localStorage.getItem("gpu_ranker_proxy") || "";
    if (savedProxy) els.corsProxy.value = savedProxy;

    App.initCpuTab?.();

    const onRelay = location.hostname === "localhost" || location.hostname === "127.0.0.1";
    relayActive = false;

    if (onRelay) {
      try {
        const h = await fetch("/api/health", { signal: AbortSignal.timeout(1200) });
        if (h.ok) {
          relayActive = true;
          const localProxy = `${location.origin}/api/proxy?url=`;
          if (![...els.corsProxy.options].some((o) => o.value === localProxy)) {
            els.corsProxy.options[0].value = localProxy;
          }
          els.corsProxy.value = localProxy;
        }
      } catch { /* relay not running */ }
    }

    if (!relayActive) {
      $("relayBanner").classList.add("show");
    } else {
      if (!benchmarks.isTechCityCached()) {
        await gpuCtrl.syncTechCity(true);
      }
      const storeCache = bridgeManager.loadFromStoreCache();
      if (storeCache?.items?.length) {
        gpuCtrl.processListings(storeCache.items);
      } else {
        await gpuCtrl.fetchActiveBridges();
      }
      document.dispatchEvent(new CustomEvent("relay:ready"));
    }

    renderBenchmarksTab();
    gpuCtrl.render();
  }

  init();
})((window.App = window.App || {}));
