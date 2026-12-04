(function (App) {
  "use strict";

  /** Escape HTML special characters safely. */
  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /** Set a status bar message inside a tab panel. */
  function setStatus(statusEl, msg, type = "info", spinner = false) {
    if (!statusEl) return;
    statusEl.className = `status ${type}`;
    statusEl.innerHTML = (spinner ? '<div class="spin"></div>' : "") + esc(msg);
  }

  function hideStatus(statusEl) {
    if (statusEl) statusEl.className = "status";
  }

  /**
   * Create a shared listings tab controller (used by both GPUs and CPUs).
   * Eliminates duplication of stats, filtering, sorting, fetching, syncing, and AI summaries.
   */
  function createListingsController(opts) {
    const {
      category = "gpu",
      els,
      benchmarks,
      bridgeManager,
      normalizer,
      getProxyBase,
      matchesFeature,
      renderSpecChips,
      renderExtraMetrics,
      stripBrandPrefix = (n) => n,
      emptyTitleKey = "emptyTitle",
      emptyDescKey = "emptyDesc",
      emptyFilteredKey = "emptyFiltered",
      onRenderBenchmarks,
      onAfterLoad
    } = opts;

    const { i18n } = App;
    let items = [];
    const uncheckedSources = new Set();

    function updateStats(list) {
      els.sTotal.textContent = list.length;
      const matched = list.filter((i) => i.matchType !== "none");
      const pct = list.length ? Math.round((matched.length / list.length) * 100) : 0;
      els.sMatched.textContent = `${matched.length} (${pct}%)`;
      const best = [...matched].sort((a, b) => b.valueScore - a.valueScore)[0];
      els.sBest.textContent = best ? stripBrandPrefix(best.canonicalName) : "—";
      const avg = list.length ? Math.round(list.reduce((s, i) => s + i.price, 0) / list.length) : 0;
      els.sAvg.textContent = avg ? `${avg.toLocaleString()} TMT` : "—";
    }

    function updateSourceFilter() {
      if (!els.filterSource) return;
      const sources = [...new Set(items.map((i) => i.source))];
      if (App.customSelect?.renderMultiCheckboxSelect) {
        App.customSelect.renderMultiCheckboxSelect(els.filterSource, {
          options: sources,
          uncheckedSet: uncheckedSources,
          allLabel: i18n.t("filterAllSources"),
          onChange: render
        });
      }
    }

    function getFilteredItems() {
      const q = els.searchInput.value.trim().toLowerCase();
      const brandSet = els.filterBrand?._selectedSet || null;
      const totalBrands = els.filterBrand ? els.filterBrand.options.length - 1 : 0;
      const brand = els.filterBrand?.value || "all";
      const sort = els.sortBy.value;
      const classSet = els.filterClass?._selectedSet || null;
      const cls = els.filterClass ? els.filterClass.value : "all";
      const featSet = els.filterFeature?._selectedSet || null;
      const feat = els.filterFeature ? els.filterFeature.value : "all";
      const matchOnly = els.matchedOnly.checked;
      const statsOnly = els.statsMatchedOnly ? els.statsMatchedOnly.checked : false;
      const priceMin = els.priceMin ? parseFloat(els.priceMin.value) || 0 : 0;
      const priceMax = els.priceMax ? parseFloat(els.priceMax.value) || Infinity : Infinity;
      const scoreMin = els.scoreMin ? parseFloat(els.scoreMin.value) || 0 : 0;
      const scoreMax = els.scoreMax ? parseFloat(els.scoreMax.value) || Infinity : Infinity;
      const yearMin = els.yearMin ? parseInt(els.yearMin.value, 10) || 0 : 0;
      const yearMax = els.yearMax ? parseInt(els.yearMax.value, 10) || Infinity : Infinity;

      const filtered = items.filter((item) => {
        if (matchOnly && item.matchType === "none") return false;
        if (statsOnly && !item.specs?.statsMatched) return false;
        if (brandSet) {
          if (brandSet.size < totalBrands && !brandSet.has(item.brand)) return false;
        } else if (brand !== "all" && item.brand !== brand) {
          return false;
        }
        if (uncheckedSources.has(item.source)) return false;
        if (classSet && classSet.size > 0) {
          const itemCls = category === "mb" ? (item.specs?.socket || "") : (item.specs?.cpuClass || "desktop");
          if (!classSet.has(itemCls)) return false;
        } else if (!classSet && cls !== "all" && opts.matchesClass && !opts.matchesClass(item, cls)) {
          return false;
        }
        if (q && !item.title.toLowerCase().includes(q) &&
          !item.canonicalName.toLowerCase().includes(q) &&
          !item.source.toLowerCase().includes(q)) return false;
        if (matchesFeature) {
          if (featSet && featSet.size > 0) {
            for (const f of featSet) {
              if (!matchesFeature(item.specs, f)) return false;
            }
          } else if (!featSet && feat !== "all" && !matchesFeature(item.specs, feat)) {
            return false;
          }
        }
        if (priceMin > 0 && item.price < priceMin) return false;
        if (priceMax < Infinity && item.price > priceMax) return false;
        if (scoreMin > 0 && (item.perfScore || 0) < scoreMin) return false;
        if (scoreMax < Infinity && (item.perfScore || 0) > scoreMax) return false;
        if (yearMin > 0 && (!item.specs?.releaseYear || item.specs.releaseYear < yearMin)) return false;
        if (yearMax < Infinity && (!item.specs?.releaseYear || item.specs.releaseYear > yearMax)) return false;
        return true;
      });

      filtered.sort((a, b) => {
        if (sort === "value") return b.valueScore - a.valueScore;
        if (sort === "perf") return b.perfScore - a.perfScore;
        if (sort === "feature") return (b.specs?.featureScore || 0) - (a.specs?.featureScore || 0);
        if (sort === "price-asc") return a.price - b.price;
        return b.price - a.price;
      });

      return filtered;
    }

    function render() {
      if (!items.length) {
        updateStats([]);
        els.grid.innerHTML = `<div class="empty"><h3>${esc(i18n.t(emptyTitleKey))}</h3><p>${esc(i18n.t(emptyDescKey))}</p></div>`;
        return;
      }

      const filtered = getFilteredItems();
      updateStats(filtered);
      document.dispatchEvent(new CustomEvent("listings:updated", { detail: { category } }));

      if (!filtered.length) {
        els.grid.innerHTML = `<div class="empty"><p>${esc(i18n.t(emptyFilteredKey))}</p></div>`;
        return;
      }

      const isCpu = category === "cpu";
      const isMb = category === "mb";
      const maxPerf = isCpu ? Math.max(1, ...filtered.map((i) => i.perfScore || 0)) : 100;

      els.grid.innerHTML = filtered.map((item, idx) => {
        const scoreSource = isMb ? "MotherboardDB" : (isCpu ? "Geekbench" : "TechCity");
        const badgeCls = (item.matchType === "regex" || item.matchType === "mbdb") ? "badge-regex" : item.matchType === "ai" ? "badge-ai" : "badge-none";
        const badgeTxt = (item.matchType === "regex" || item.matchType === "mbdb")
          ? `✓ ${scoreSource}`
          : item.matchType === "ai"
            ? `✦ AI · ${scoreSource}`
            : `? ${i18n.t("badgeNone")}`;
        const statsBadgeHtml = isMb
          ? ""
          : (item.specs?.statsMatched
            ? `<span class="badge badge-stats" title="Hardware specs fetched from Technical City">✓ TechCity Stats</span>`
            : (item.matchType !== "none"
              ? `<span class="badge badge-none" title="Technical City hardware specs not found">○ No Stats</span>`
              : ""));

        const benchTarget = isMb
          ? (item.specs?.mbdbUrl || `https://motherboarddb.com/motherboards/?search=${encodeURIComponent(item.matchType !== "none" ? item.canonicalName : item.title)}`)
          : isCpu
            ? (item.gbUrl || item.tcUrl || `https://browser.geekbench.com/search?q=${encodeURIComponent(item.matchType !== "none" ? item.canonicalName : item.title)}`)
            : (item.tcUrl || `https://technical.city/en/search?q=${encodeURIComponent(item.matchType !== "none" ? item.canonicalName : item.title)}`);
        const benchLabel = isMb ? "📊 MotherboardDB ↗" : isCpu ? "📊 Geekbench ↗" : "📊 Technical City ↗";
        const benchTitle = isMb ? `${item.canonicalName} — MotherboardDB` : isCpu ? `${item.canonicalName} — Geekbench` : `${item.canonicalName} — Technical City`;

        const specChips = renderSpecChips ? renderSpecChips(item.specs, esc) : "";
        const extraMetrics = renderExtraMetrics ? renderExtraMetrics(item.specs, esc, i18n) : "";
        const cardWarnCls = item.warningLevel === "danger" ? "card-danger" : item.warningLevel === "caution" ? "card-caution" : "";
        const riskFlags = [...(item.drawbacks || [])];
        if (!riskFlags.length && item.pcBundleOnly) riskFlags.push("Bundle / w/ PC");
        if (!riskFlags.length && item.condition === "used") riskFlags.push("Used");
        const riskChipsHtml = riskFlags.length
          ? `<div class="ai-flags-row">${riskFlags.map((f) => `<span class="risk-chip ${item.warningLevel === "danger" ? "risk-danger" : "risk-caution"}" title="${esc(item.aiReason || f)}">⚠ ${esc(f)}</span>`).join("")}</div>`
          : "";
        const descNoteHtml = item.description
          ? `<div class="card-desc" title="${esc(item.description)}">${esc(item.description)}</div>`
          : "";
        const imgHtml = item.image
          ? `<div class="card-thumb" data-img-idx="${idx}" title="Click to view full image"><img src="${esc(item.image)}" alt="${esc(item.canonicalName)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.style.display='none'" /></div>`
          : "";

        return `
          <article class="card ${cardWarnCls}">
            <div class="card-top">
              <span class="rank">#${idx + 1}</span>
              <div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">
                <span class="badge ${badgeCls}">${esc(badgeTxt)}</span>
                ${statsBadgeHtml}
              </div>
            </div>
            <div class="card-head-row">
              ${imgHtml}
              <div class="card-title-wrap">
                <div class="canonical">${esc(item.canonicalName)}</div>
                <div class="raw" title="${esc(item.title)}">${esc(item.title)}</div>
              </div>
            </div>
            ${descNoteHtml}
            ${riskChipsHtml}
            ${specChips}
            <div class="metrics">
              <div>
                <div class="metric-label">${esc(i18n.t("metricPrice"))}</div>
                <div class="metric-val">${item.price.toLocaleString()} ${esc(item.currency)}</div>
              </div>
              ${isMb ? `
              <div>
                <div class="metric-label">Socket</div>
                <div class="metric-val">${esc(item.specs?.socket || "—")}</div>
              </div>
              <div>
                <div class="metric-label">Chipset</div>
                <div class="metric-val">${esc(item.specs?.chipset || "—")}</div>
              </div>
              <div>
                <div class="metric-label">Memory</div>
                <div class="metric-val">${esc(item.specs?.ddr || "—")}</div>
              </div>` : isCpu ? `
              <div>
                <div class="metric-label">${esc(i18n.t("metricSingleCore"))}</div>
                <div class="metric-val">${item.singleCoreScore ? item.singleCoreScore.toLocaleString() : "—"}</div>
              </div>
              <div>
                <div class="metric-label">${esc(i18n.t("metricMultiCore"))}</div>
                <div class="metric-val">${item.multiCoreScore ? item.multiCoreScore.toLocaleString() : "—"}</div>
              </div>
              <div>
                <div class="metric-label">${esc(i18n.t("metricGaming"))}</div>
                <div class="metric-val">${item.perfScore ? Math.round(item.perfScore).toLocaleString() : "—"}</div>
              </div>
              <div>
                <div class="metric-label">${esc(i18n.t("metricValueCpu"))}</div>
                <div class="metric-val green">${item.valueScore ? item.valueScore.toFixed(2) : "—"}</div>
              </div>` : `
              <div>
                <div class="metric-label">${esc(i18n.t("metricPerf"))}</div>
                <div class="metric-val">${item.perfScore ? item.perfScore.toFixed(1) : "—"}</div>
              </div>
              <div>
                <div class="metric-label">${esc(i18n.t("metricValue"))}</div>
                <div class="metric-val green">${item.valueScore ? item.valueScore.toFixed(2) : "—"}</div>
              </div>`}
              ${extraMetrics}
            </div>
            ${isMb ? "" : `
            <div class="bar-bg" title="${isCpu ? `${Math.round(item.perfScore || 0)} Gaming` : `${item.perfScore}/100`}">
              <div class="bar" style="width:${isCpu ? (item.perfScore ? Math.min(100, Math.round((item.perfScore / maxPerf) * 100)) : 0) : Math.min(100, item.perfScore || 0)}%"></div>
            </div>`}
            <div class="card-foot">
              <span class="card-source">${esc(item.source)}</span>
              <div class="card-actions">
                <button type="button" class="btn btn-secondary btn-sm btn-card btn-compare ${App.compare?.isSelected(category, item) ? "active" : ""}" data-compare-idx="${idx}" title="Compare">${App.compare?.isSelected(category, item) ? "✓ Comparing" : "⚖️ Compare"}</button>
                ${isMb ? "" : `<a class="btn btn-secondary btn-sm btn-card" href="${esc(benchTarget)}" target="_blank" rel="noopener" title="${esc(benchTitle)}">${benchLabel}</a>`}
                <a class="btn btn-secondary btn-sm btn-card btn-card-primary" href="${esc(item.url)}" target="_blank" rel="noopener">${esc(i18n.t("viewListing"))} ↗</a>
              </div>
            </div>
          </article>`;
      }).join("");

      els.grid.querySelectorAll(".btn-compare").forEach((btn) => {
        btn.addEventListener("click", () => {
          const item = filtered[Number(btn.dataset.compareIdx)];
          if (item && App.compare?.toggle) {
            App.compare.toggle(category, item);
          }
        });
      });

      els.grid.querySelectorAll(".card-thumb").forEach((thumb) => {
        thumb.addEventListener("click", () => {
          const item = filtered[Number(thumb.dataset.imgIdx)];
          if (item) App.openImageLightbox?.(item);
        });
      });
    }

    async function ensureBenchmarksCached() {
      if (!benchmarks) return true;
      const cached = benchmarks.isCached ? benchmarks.isCached() : benchmarks.isTechCityCached?.();
      if (cached) return true;
      const label = benchmarks.sourceName === "Geekbench" ? "Geekbench CPU scores" : "Technical City GPU scores";
      setStatus(els.status, `Fetching ${label} first…`, "info", true);
      await syncTechCity(true);
      return Boolean(benchmarks.isCached ? benchmarks.isCached() : benchmarks.isTechCityCached?.());
    }

    async function processListings(raw) {
      await ensureBenchmarksCached();
      setStatus(els.status, i18n.t("statusNormalizing", { count: raw.length }), "info", true);
      items = await normalizer.normalizeListings(raw);
      updateStats(items);
      updateSourceFilter();
      render();
      const matched = items.filter((i) => i.matchType !== "none").length;
      const loadedKey = category === "cpu" ? "statusLoadedCpu" : category === "mb" ? "statusLoadedMb" : "statusLoaded";
      setStatus(els.status, i18n.t(loadedKey, { count: items.length, matched }), "ok");
      if (typeof onAfterLoad === "function") onAfterLoad(items);
      document.dispatchEvent(new CustomEvent("listings:updated", { detail: { category } }));
    }

    async function fetchActiveBridges() {
      const enabled = bridgeManager.getAll().filter((b) => b.enabled);
      if (!enabled.length) {
        setStatus(els.status, "Enable at least one bridge in Bridge Manager first.", "error");
        return;
      }
      els.btnFetch.disabled = true;
      try {
        await ensureBenchmarksCached();
        setStatus(els.status, i18n.t("statusFetching", { count: enabled.length }), "info", true);
        const { items: fetched, errors } = await bridgeManager.fetchAllActive(getProxyBase());
        if (fetched.length) {
          await processListings(fetched);
          if (errors.length) {
            const extra = errors.map((e) => `${e.name}: ${e.error}`).join("; ");
            setStatus(els.status, `${els.status.textContent} (skipped: ${extra})`, "ok");
          }
        } else {
          const errText = errors.map((e) => `${e.name}: ${e.error}`).join("; ") || "0 items found";
          setStatus(els.status, `No items fetched (${errText}). Run launch_webview.bat for the automated relay.`, "error");
        }
      } finally {
        els.btnFetch.disabled = false;
      }
    }

    async function syncTechCity(silent = false, pages = undefined) {
      const isGeekbench = benchmarks.sourceName === "Geekbench";
      const sourceLabel = isGeekbench ? "Geekbench" : "Technical City";
      const syncFn = benchmarks.syncFromGeekbench || benchmarks.syncFromTechnicalCity || benchmarks.syncFromTechCity;
      if (!syncFn) return;
      els.btnSyncTc.disabled = true;
      if (!silent) setStatus(els.status, `Syncing scores from ${sourceLabel}…`, "info", true);
      try {
        const arg2 = isGeekbench ? !silent : pages;
        const { count, total } = await syncFn(getProxyBase(), arg2);
        if (count > 0) {
          if (items.length) {
            await processListings(items.map((i) => ({ ...i, matchType: undefined, perfScore: undefined, valueScore: undefined })));
          }
          setStatus(els.status, `Synced ${count} ${sourceLabel} scores (${total} total). Cached.`, "ok");
          if (typeof onRenderBenchmarks === "function") onRenderBenchmarks();
        } else if (!silent) {
          setStatus(els.status, `${sourceLabel} sync returned 0 rows.`, "error");
        }
      } catch (err) {
        if (!silent) setStatus(els.status, `${sourceLabel} sync failed: ${err.message}. Run launch_webview.bat for local relay.`, "error");
      } finally {
        els.btnSyncTc.disabled = false;
      }
    }

    async function runAiSummary() {
      if (!App.aiPromptFeed?.hasConfiguredEndpoint()) {
        setStatus(els.status, "Add an AI API key in Settings → AI Providers & Endpoints to use AI Summary.", "error");
        return;
      }
      const activeItems = getFilteredItems();
      if (!activeItems.length) {
        setStatus(els.status, items.length ? i18n.t(emptyFilteredKey) : "Load listings first (Fetch Active Bridges or Load Demo Data in Settings).", "error");
        return;
      }

      els.btnAiSummary.disabled = true;
      setStatus(els.status, "Generating AI buying summary…", "info", true);
      try {
        const sorted = [...activeItems].sort((a, b) => b.valueScore - a.valueScore);
        const { text, usage, endpoint } = await App.aiPromptFeed.generateSummary(sorted, "", i18n.getLang(), category);
        const tokText = usage?.totalTokenCount ? `${usage.totalTokenCount.toLocaleString()} tokens` : "";
        const epText = endpoint ? `${endpoint.model}` : "";
        els.aiSummaryBox.innerHTML = `
          <div class="ai-summary-head">
            <div>
              <h3>✨ ${esc(i18n.t("aiSummaryTitle"))}</h3>
              <div class="ai-summary-meta">${esc([epText, tokText].filter(Boolean).join(" · "))}</div>
            </div>
            <button class="btn btn-ghost btn-sm btn-close-summary">✕</button>
          </div>
          <div class="ai-summary-body">${esc(text)}</div>`;
        els.aiSummaryBox.classList.add("open");
        els.aiSummaryBox.querySelector(".btn-close-summary")?.addEventListener("click", () => els.aiSummaryBox.classList.remove("open"));
        hideStatus(els.status);
      } catch (err) {
        setStatus(els.status, `AI Summary failed: ${err.message}`, "error");
      } finally {
        els.btnAiSummary.disabled = false;
      }
    }

    function wireEvents() {
      els.btnFetch?.addEventListener("click", fetchActiveBridges);
      els.btnSyncTc?.addEventListener("click", () => syncTechCity(false));
      els.btnAiSummary?.addEventListener("click", runAiSummary);

      [els.searchInput, els.filterBrand, els.sortBy, els.filterClass, els.filterFeature, els.matchedOnly, els.statsMatchedOnly, els.priceMin, els.priceMax, els.scoreMin, els.scoreMax, els.yearMin, els.yearMax]
        .filter(Boolean)
        .forEach((el) => {
          el.addEventListener("input", render);
          el.addEventListener("change", render);
        });

      document.addEventListener("i18n:changed", () => {
        updateSourceFilter();
        render();
      });

      document.addEventListener("compare:updated", render);
    }

    return {
      getItems: () => items,
      getFilteredItems,
      render,
      processListings,
      fetchActiveBridges,
      syncTechCity,
      runAiSummary,
      wireEvents,
      setStatus: (msg, type, spin) => setStatus(els.status, msg, type, spin),
      hideStatus: () => hideStatus(els.status)
    };
  }

  App.uiHelpers = { esc, setStatus, hideStatus };
  App.createListingsController = createListingsController;
})((window.App = window.App || {}));
