(function (App) {
  "use strict";

  const { i18n, theme, bridgeManager, normalizer, benchmarks } = App;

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
    grid: $("grid"),
    // Bridge modal
    bridgeModal: $("bridgeModal"),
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
    tcSearch: $("tcSearch"),
    tcFilterBrand: $("tcFilterBrand"),
    tcCacheInfo: $("tcCacheInfo"),
    tcGrid: $("tcGrid"),
    // AI Usage tab
    btnResetAiUsage: $("btnResetAiUsage"),
    aiUsageStats: $("aiUsageStats"),
    aiQuotaBars: $("aiQuotaBars"),
    aiHistoryList: $("aiHistoryList")
  };

  let allItems = [];
  let relayActive = false;
  App.getLoadedListings = () => allItems;

  // ─── Utility ───────────────────────────────────────────────────────────────
  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function setStatus(msg, type = "info", spinner = false) {
    els.status.className = `status ${type}`;
    els.status.innerHTML = (spinner ? '<div class="spin"></div>' : "") + esc(msg);
  }

  function hideStatus() { els.status.className = "status"; }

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
    });
  });

  // ─── Stats ────────────────────────────────────────────────────────────────
  function updateStats(items) {
    els.sTotal.textContent = items.length;
    const matched = items.filter((i) => i.matchType !== "none");
    const pct = items.length ? Math.round((matched.length / items.length) * 100) : 0;
    els.sMatched.textContent = `${matched.length} (${pct}%)`;
    const best = [...matched].sort((a, b) => b.valueScore - a.valueScore)[0];
    els.sBest.textContent = best
      ? best.canonicalName.replace(/^(NVIDIA GeForce|AMD Radeon)\s+/i, "") : "—";
    const avg = items.length
      ? Math.round(items.reduce((s, i) => s + i.price, 0) / items.length) : 0;
    els.sAvg.textContent = avg ? `${avg.toLocaleString()} TMT` : "—";
  }

  // ─── Source filter ────────────────────────────────────────────────────────
  function updateSourceFilter() {
    const cur = els.filterSource.value;
    const sources = [...new Set(allItems.map((i) => i.source))];
    els.filterSource.innerHTML =
      `<option value="all">${esc(i18n.t("filterAllSources"))}</option>` +
      sources.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
    if (sources.includes(cur)) els.filterSource.value = cur;
  }

  // ─── Render GPU cards ─────────────────────────────────────────────────────
  function render() {
    const q = els.searchInput.value.trim().toLowerCase();
    const brand = els.filterBrand.value;
    const src = els.filterSource.value;
    const sort = els.sortBy.value;
    const feat = els.filterFeature ? els.filterFeature.value : "all";
    const matchOnly = els.matchedOnly.checked;

    if (!allItems.length) {
      els.grid.innerHTML = `<div class="empty"><h3>${esc(i18n.t("emptyTitle"))}</h3><p>${esc(i18n.t("emptyDesc"))}</p></div>`;
      return;
    }

    const filtered = allItems.filter((item) => {
      if (matchOnly && item.matchType === "none") return false;
      if (brand !== "all" && item.brand !== brand) return false;
      if (src !== "all" && item.source !== src) return false;
      if (q && !item.title.toLowerCase().includes(q) &&
        !item.canonicalName.toLowerCase().includes(q) &&
        !item.source.toLowerCase().includes(q)) return false;
      if (App.gpuSpecs && feat !== "all" && !App.gpuSpecs.matchesFeatureFilter(item.specs, feat)) return false;
      return true;
    });

    filtered.sort((a, b) => {
      if (sort === "value") return b.valueScore - a.valueScore;
      if (sort === "perf") return b.perfScore - a.perfScore;
      if (sort === "feature") return (b.specs?.featureScore || 0) - (a.specs?.featureScore || 0);
      if (sort === "price-asc") return a.price - b.price;
      return b.price - a.price;
    });

    if (!filtered.length) {
      els.grid.innerHTML = `<div class="empty"><p>${esc(i18n.t("emptyFiltered"))}</p></div>`;
      return;
    }

    els.grid.innerHTML = filtered.map((item, idx) => {
      const badgeCls = item.matchType === "regex" ? "badge-regex" : item.matchType === "ai" ? "badge-ai" : "badge-none";
      const badgeTxt = item.matchType === "regex"
        ? `✓ ${i18n.t("badgeRegex")}`
        : item.matchType === "ai"
          ? `✦ ${i18n.t("badgeAi")}`
          : `? ${i18n.t("badgeNone")}`;

      const tcTarget = item.tcUrl ||
        `https://technical.city/en/search?q=${encodeURIComponent(item.matchType !== "none" ? item.canonicalName : item.title)}`;

      const sp = item.specs;
      const specChips = sp ? `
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
          ${sp.fp8Native
          ? `<span class="spec-chip chip-fp8" title="${esc(sp.fp8)}">🧠 ${esc(sp.fp8Short)}</span>`
          : ""}
        </div>` : "";

      const rtMetric = sp && sp.hasRt && sp.rtScore > 0 ? `
        <div>
          <div class="metric-label">${esc(i18n.t("metricRt"))}</div>
          <div class="metric-val amber">${sp.rtScore.toFixed(1)}</div>
        </div>` : "";

      const featMetric = sp && sp.featureScore > 0 ? `
        <div>
          <div class="metric-label">${esc(i18n.t("metricFeature"))}</div>
          <div class="metric-val accent">${sp.featureScore.toFixed(1)}</div>
        </div>` : "";

      return `
        <article class="card">
          <div class="card-top">
            <span class="rank">#${idx + 1}</span>
            <span class="badge ${badgeCls}">${esc(badgeTxt)}</span>
          </div>
          <div>
            <div class="canonical">${esc(item.canonicalName)}</div>
            <div class="raw" title="${esc(item.title)}">${esc(item.title)}</div>
          </div>
          ${specChips}
          <div class="metrics">
            <div>
              <div class="metric-label">${esc(i18n.t("metricPrice"))}</div>
              <div class="metric-val">${item.price.toLocaleString()} ${esc(item.currency)}</div>
            </div>
            <div>
              <div class="metric-label">${esc(i18n.t("metricPerf"))}</div>
              <div class="metric-val">${item.perfScore ? item.perfScore.toFixed(1) : "—"}</div>
            </div>
            <div>
              <div class="metric-label">${esc(i18n.t("metricValue"))}</div>
              <div class="metric-val green">${item.valueScore ? item.valueScore.toFixed(2) : "—"}</div>
            </div>
            ${rtMetric}
            ${featMetric}
          </div>
          <div class="bar-bg" title="${item.perfScore}/100">
            <div class="bar" style="width:${Math.min(100, item.perfScore || 0)}%"></div>
          </div>
          <div class="card-foot">
            <span class="card-source">${esc(item.source)}</span>
            <div class="card-actions">
              <a class="btn btn-secondary btn-sm btn-card" href="${esc(tcTarget)}" target="_blank" rel="noopener" title="${esc(item.canonicalName)} — Technical City">📊 Technical City ↗</a>
              <a class="btn btn-secondary btn-sm btn-card btn-card-primary" href="${esc(item.url)}" target="_blank" rel="noopener">${esc(i18n.t("viewListing"))} ↗</a>
            </div>
          </div>
        </article>`;
    }).join("");
  }

  // ─── Render Benchmarks tab ────────────────────────────────────────────────
  function renderBenchmarksTab() {
    const q = els.tcSearch.value.trim().toLowerCase();
    const brand = els.tcFilterBrand.value;
    const list = benchmarks.list.filter((g) => {
      if (brand !== "all" && g.brand !== brand) return false;
      if (q && !g.name.toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => b.score - a.score);

    const cached = benchmarks.isTechCityCached();
    const ts = benchmarks.cacheTimestamp();
    els.tcCacheInfo.innerHTML = cached && ts
      ? `${i18n.t("cacheFrom")}: <span>${new Date(ts).toLocaleString()}</span> (${list.length} ${i18n.t("cacheModels")})`
      : `${i18n.t("cacheBuiltin")} (${list.length} ${i18n.t("cacheModels")})`;

    if (!list.length) {
      els.tcGrid.innerHTML = `<div class="empty" style="grid-column:1/-1"><p>No GPUs match your filters.</p></div>`;
      return;
    }

    const maxScore = list[0]?.score || 100;
    els.tcGrid.innerHTML = list.map((g) => {
      const brandCls = g.brand === "NVIDIA" ? "nvidia" : g.brand === "AMD" ? "amd" : "other";
      const sp = App.gpuSpecs ? App.gpuSpecs.resolveSpecs(g.name, g.name, g.score, null) : null;
      const chips = sp ? [
        sp.vramDisplay && sp.vramDisplay !== "—" ? `<span class="spec-chip chip-vram">💾 ${esc(sp.vramDisplay)}</span>` : "",
        sp.hasDlss5 ? `<span class="spec-chip chip-dlss5">⚡ ${esc(sp.dlss)}</span>` : (sp.hasDlss || sp.dlss !== "—" ? `<span class="spec-chip">${esc(sp.dlss)}</span>` : ""),
        sp.hasFrameGen ? `<span class="spec-chip chip-fg">${esc(sp.frameGen)}</span>` : "",
        sp.hasRt ? `<span class="spec-chip chip-rt">${esc(sp.rtGen)}</span>` : "",
        sp.fp8Native ? `<span class="spec-chip chip-fp8">🧠 ${esc(sp.fp8Short)}</span>` : ""
      ].filter(Boolean).join("") : "";
      return `
        <div class="tc-card">
          <div class="tc-card-top">
            <div>
              <div class="tc-name">${esc(g.name)}</div>
              <span class="tc-brand ${brandCls}">${esc(g.brand)}</span>
            </div>
            <div class="tc-score">${g.score.toFixed(1)}</div>
          </div>
          <div class="tc-bar-bg">
            <div class="tc-bar" style="width:${Math.round((g.score / maxScore) * 100)}%"></div>
          </div>
          ${chips ? `<div class="gpu-specs-row tc-spec-row">${chips}</div>` : ""}
          <div class="tc-footer">
            <a class="link" style="font-size:.78rem" href="${esc(g.tcUrl)}" target="_blank" rel="noopener">View on Technical City ↗</a>
          </div>
        </div>`;
    }).join("");
  }

  // ─── Process & normalize listings ─────────────────────────────────────────
  async function processListings(raw) {
    setStatus(i18n.t("statusNormalizing", { count: raw.length }), "info", true);
    allItems = await normalizer.normalizeListings(raw);
    updateStats(allItems);
    updateSourceFilter();
    render();
    const matched = allItems.filter((i) => i.matchType !== "none").length;
    setStatus(i18n.t("statusLoaded", { count: allItems.length, matched }), "ok");
    document.dispatchEvent(new CustomEvent("listings:updated"));
  }

  // ─── Sync Technical City ──────────────────────────────────────────────────
  async function syncTechCity(silent = false) {
    els.btnSyncTc.disabled = true;
    if (!silent) setStatus("Syncing GPU scores from Technical City…", "info", true);
    try {
      const { count, total } = await benchmarks.syncFromTechnicalCity(proxyBase(), 5);
      if (count > 0) {
        if (allItems.length) await processListings(allItems.map((i) => ({ ...i, matchType: undefined, perfScore: undefined, valueScore: undefined })));
        setStatus(`Synced ${count} live GPU scores (${total} total). Cache updated for 24h.`, "ok");
        renderBenchmarksTab();
      } else {
        if (!silent) setStatus("Technical City sync returned 0 rows. Using built-in benchmarks.", "error");
      }
    } catch (err) {
      if (!silent) setStatus(`Technical City sync failed: ${err.message}. Run launch_webview.bat for local relay.`, "error");
    } finally {
      els.btnSyncTc.disabled = false;
    }
  }

  // ─── Fetch active bridges ─────────────────────────────────────────────────
  async function fetchActiveBridges() {
    const enabled = bridgeManager.getAll().filter((b) => b.enabled);
    if (!enabled.length) {
      setStatus("Enable at least one bridge in Bridge Manager first.", "error");
      return;
    }
    els.btnFetch.disabled = true;
    setStatus(i18n.t("statusFetching", { count: enabled.length }), "info", true);
    try {
      const { items, errors } = await bridgeManager.fetchAllActive(proxyBase());
      if (items.length) {
        await processListings(items);
        if (errors.length) {
          const extra = errors.map((e) => `${e.name}: ${e.error}`).join("; ");
          setStatus(`${els.status.textContent} (skipped: ${extra})`, "ok");
        }
      } else {
        const errText = errors.map((e) => `${e.name}: ${e.error}`).join("; ") || "0 items found";
        setStatus(`No items fetched (${errText}). Run launch_webview.bat for the automated relay.`, "error");
      }
    } finally {
      els.btnFetch.disabled = false;
    }
  }

  // ─── Bridge Manager modal ──────────────────────────────────────────────────
  function renderBridgeModal() {
    els.bridgeList.innerHTML = bridgeManager.getAll().map((b) => `
      <div class="bridge-row" data-bid="${esc(b.id)}">
        <input type="checkbox" class="b-enable" ${b.enabled ? "checked" : ""} />
        <span class="bridge-name">${esc(b.name)}</span>
        <input type="url" class="b-url" value="${esc(b.url)}" placeholder="https://..." />
        <button class="btn btn-secondary btn-sm b-test">${esc(i18n.t("bridgeTest"))}</button>
        <div class="bridge-status" id="bst-${esc(b.id)}"></div>
      </div>`).join("");

    els.bridgeList.querySelectorAll(".bridge-row").forEach((row) => {
      const id = row.dataset.bid;
      const chk = row.querySelector(".b-enable");
      const url = row.querySelector(".b-url");
      const tst = row.querySelector(".b-test");
      const st = row.querySelector(".bridge-status");
      chk.addEventListener("change", () => bridgeManager.updateBridge(id, { enabled: chk.checked }));
      url.addEventListener("change", () => bridgeManager.updateBridge(id, { url: url.value.trim() }));
      tst.addEventListener("click", async () => {
        tst.disabled = true;
        st.textContent = "Testing…";
        const proxy = els.bridgeTestProxy.value;
        const res = await bridgeManager.testConnection(id, proxy);
        st.textContent = res.ok
          ? i18n.t("statusConnOk", { name: b.name || id, code: res.code })
          : i18n.t("statusConnFail", { name: b.name || id, error: res.error });
        st.style.color = res.ok ? "var(--green)" : "var(--red)";
        tst.disabled = false;
      });
    });
  }

  // ─── Settings modal ───────────────────────────────────────────────────────
  function updateCacheInfo() {
    const tcTs = benchmarks.cacheTimestamp();
    const storeCached = bridgeManager.loadFromStoreCache();
    const chatStats = App.aiChat?.getCacheStats();
    els.cacheInfo.innerHTML = [
      `<b>Technical City:</b> ${tcTs ? `Cached at ${new Date(tcTs).toLocaleString()}` : "Not cached (using built-in)"}`,
      `<b>Store listings:</b> ${storeCached ? `Cached at ${new Date(storeCached.ts).toLocaleString()} (${storeCached.items.length} items)` : "Not cached"}`,
      chatStats ? `<b>AI Chat Tree:</b> ${chatStats.chatCount} chats (${chatStats.nodeCount} nodes cached)` : ""
    ].filter(Boolean).join("<br/>");
  }

  els.btnClearTcCache.addEventListener("click", () => {
    localStorage.removeItem("gpu_ranker_techcity_v2");
    setStatus("Technical City cache cleared.", "ok"); updateCacheInfo();
  });
  els.btnClearStoreCache.addEventListener("click", () => {
    localStorage.removeItem("gpu_ranker_store_cache_v1");
    setStatus("Store cache cleared.", "ok"); updateCacheInfo();
  });
  els.btnClearAiCache.addEventListener("click", () => {
    localStorage.removeItem("gpu_ranker_ai_cache_v1");
    setStatus("AI title cache cleared.", "ok");
  });
  els.btnClearChatSettings?.addEventListener("click", () => {
    App.aiChat?.clearCache();
    setStatus("AI chat tree cache cleared.", "ok"); updateCacheInfo();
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
            <input type="radio" name="activeEp" class="ep-active" ${isActive ? "checked" : ""} title="Primary active endpoint" />
            <input type="checkbox" class="ep-enable" ${ep.enabled !== false ? "checked" : ""} title="Enable / allow failover" />
            <input type="text" class="ep-label" value="${esc(ep.label)}" placeholder="Endpoint label" />
            <select class="ep-provider" style="width:auto">
              ${providers.map((p) => `<option value="${esc(p.id)}" ${p.id === ep.provider ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
            </select>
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
              <input type="password" class="ep-key" value="${esc(ep.apiKey || "")}" placeholder="AIza..." autocomplete="off" />
            </div>
          </div>
          <div class="field">
            <label>Endpoint Base URL</label>
            <input type="url" class="ep-url" value="${esc(ep.baseUrl)}" placeholder="https://generativelanguage.googleapis.com/v1beta" />
          </div>
          <div class="ep-actions">
            <button class="btn btn-secondary btn-sm ep-fetch-models">Fetch Models</button>
            <button class="btn btn-secondary btn-sm ep-test">Test</button>
            <button class="btn btn-secondary btn-sm ep-delete">Delete</button>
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
      card.querySelector(".ep-key").addEventListener("change", () => feed.updateEndpoint(id, { apiKey: getVal(".ep-key") }));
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

  // ─── AI Summary & AI Usage Tab ────────────────────────────────────────────
  async function runAiSummary() {
    if (!App.aiPromptFeed?.hasConfiguredEndpoint()) {
      setStatus("Add an AI API key in Settings → AI Providers & Endpoints to use AI Summary.", "error");
      return;
    }
    if (!allItems.length) {
      setStatus("Load GPUs first (Fetch Active Bridges or Load Demo Data).", "error");
      return;
    }

    els.btnAiSummary.disabled = true;
    setStatus("Generating AI buying summary…", "info", true);
    try {
      const sorted = [...allItems].sort((a, b) => b.valueScore - a.valueScore);
      const { text, usage, endpoint } = await App.aiPromptFeed.generateSummary(sorted, "", i18n.getLang());
      const tokText = usage?.totalTokenCount ? `${usage.totalTokenCount.toLocaleString()} tokens` : "";
      const epText = endpoint ? `${endpoint.model}` : "";
      els.aiSummaryBox.innerHTML = `
        <div class="ai-summary-head">
          <div>
            <h3>✨ ${esc(i18n.t("aiSummaryTitle"))}</h3>
            <div class="ai-summary-meta">${esc([epText, tokText].filter(Boolean).join(" · "))}</div>
          </div>
          <button id="btnCloseSummary" class="btn btn-ghost btn-sm">✕</button>
        </div>
        <div class="ai-summary-body">${esc(text)}</div>`;
      els.aiSummaryBox.classList.add("open");
      $("btnCloseSummary").addEventListener("click", () => els.aiSummaryBox.classList.remove("open"));
      hideStatus();
    } catch (err) {
      setStatus(`AI Summary failed: ${err.message}`, "error");
    } finally {
      els.btnAiSummary.disabled = false;
    }
  }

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
  document.addEventListener("i18n:changed", () => { render(); renderBenchmarksTab(); renderAiUsageTab(); });
  document.addEventListener("ai:usage-updated", renderAiUsageTab);

  els.btnFetch.addEventListener("click", fetchActiveBridges);
  els.btnSyncTc.addEventListener("click", () => syncTechCity(false));
  els.btnAiSummary.addEventListener("click", runAiSummary);
  els.btnDemo.addEventListener("click", () => {
    els.settingsModal.classList.remove("open");
    processListings(bridgeManager.getAllDemoDataAll());
  });
  els.btnResetAiUsage.addEventListener("click", () => App.aiPromptFeed.clearUsage());

  els.btnBridges.addEventListener("click", () => { renderBridgeModal(); els.bridgeModal.classList.add("open"); });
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
    hideStatus();
  });

  [els.searchInput, els.filterBrand, els.filterSource, els.sortBy, els.filterFeature, els.matchedOnly].forEach((el) => {
    el.addEventListener("input", render);
    el.addEventListener("change", render);
  });
  [els.tcSearch, els.tcFilterBrand].forEach((el) => {
    el.addEventListener("input", renderBenchmarksTab);
    el.addEventListener("change", renderBenchmarksTab);
  });

  // Close modals on backdrop click
  [els.bridgeModal, els.settingsModal].forEach((m) => {
    m.addEventListener("click", (e) => { if (e.target === m) m.classList.remove("open"); });
  });

  // ─── Init ─────────────────────────────────────────────────────────────────
  async function init() {
    // Apply saved preferences
    theme.applyTheme(theme.getTheme());
    syncThemeBtn();
    els.langSelect.value = i18n.getLang();
    await i18n.setLanguage(i18n.getLang());

    // Load saved proxy
    const savedProxy = localStorage.getItem("gpu_ranker_proxy") || "";
    if (savedProxy) els.corsProxy.value = savedProxy;

    // Detect if served from local relay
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
      // Show banner if not on relay
      $("relayBanner").classList.add("show");
    } else {
      // On relay: auto-sync Technical City if not cached, then fetch bridges
      if (!benchmarks.isTechCityCached()) {
        await syncTechCity(true);
      }
      // Try loading from store cache first (instant), then refresh in background
      const storeCache = bridgeManager.loadFromStoreCache();
      if (storeCache?.items?.length) {
        processListings(storeCache.items);
        // Refresh in background after 1s
        setTimeout(() => fetchActiveBridges(), 1000);
      } else {
        await fetchActiveBridges();
      }
    }

    renderBenchmarksTab();
    render();
  }

  init();
})((window.App = window.App || {}));
