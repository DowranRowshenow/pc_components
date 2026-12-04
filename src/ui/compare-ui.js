(function (App) {
  "use strict";

  const STORAGE_KEY = "gpu_ranker_compare_v1";
  const $ = (id) => document.getElementById(id);

  let state = { category: "gpu", gpu: [], cpu: [], mb: [] };

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (raw && typeof raw === "object") {
        state = {
          category: raw.category === "cpu" ? "cpu" : raw.category === "mb" ? "mb" : "gpu",
          gpu: Array.isArray(raw.gpu) ? raw.gpu : [],
          cpu: Array.isArray(raw.cpu) ? raw.cpu : [],
          mb: Array.isArray(raw.mb) ? raw.mb : []
        };
      }
    } catch { /* ignore */ }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch { /* quota */ }
  }

  function getItemId(item) {
    return item.compareId || item.url || `${item.canonicalName || item.title}|${item.source || ""}|${item.price || 0}`;
  }

  function normCat(category) {
    return category === "cpu" ? "cpu" : category === "mb" ? "mb" : "gpu";
  }

  function isSelected(category, item) {
    const cat = normCat(category);
    const id = getItemId(item);
    return state[cat].some((x) => getItemId(x) === id);
  }

  function updatePill() {
    const pill = $("compareCountPill");
    if (pill) pill.textContent = String(state.gpu.length + state.cpu.length + state.mb.length);
  }

  function toggle(category, item) {
    const cat = normCat(category);
    const id = getItemId(item);
    const idx = state[cat].findIndex((x) => getItemId(x) === id);
    if (idx >= 0) {
      state[cat].splice(idx, 1);
    } else {
      state[cat].push({ ...item, compareId: id });
      state.category = cat;
    }
    saveState();
    updatePill();
    document.dispatchEvent(new CustomEvent("compare:updated"));
    render();
    return idx < 0;
  }

  function remove(category, id) {
    const cat = category === "cpu" ? "cpu" : "gpu";
    state[cat] = state[cat].filter((x) => getItemId(x) !== id);
    saveState();
    updatePill();
    document.dispatchEvent(new CustomEvent("compare:updated"));
    render();
  }

  function clear(category) {
    const cat = category === "cpu" ? "cpu" : "gpu";
    state[cat] = [];
    saveState();
    updatePill();
    document.dispatchEvent(new CustomEvent("compare:updated"));
    render();
  }

  function getMbCandidates() {
    const loaded = App.getLoadedMbListings?.() || [];
    if (loaded.length) return loaded;
    return App.mbBridgeManager?.loadFromStoreCache()?.items || [];
  }

  function populateDatalist() {
    const dl = $("compareModelDatalist");
    const catEl = $("compareCategory");
    if (!dl || !catEl) return;
    const cat = normCat(catEl.value);
    const esc = App.uiHelpers?.esc || ((s) => String(s));

    if (cat === "mb") {
      const names = [...new Set(getMbCandidates().map((m) => m.canonicalName || m.title).filter(Boolean))];
      dl.innerHTML = names.map((n) => `<option value="${esc(n)}"></option>`).join("");
      return;
    }

    const bench = cat === "cpu" ? App.cpuBenchmarks : App.benchmarks;
    const list = bench?.list || [];
    dl.innerHTML = list.map((m) => `<option value="${esc(m.name)}"></option>`).join("");
  }

  async function addModelByName(nameInput) {
    const catEl = $("compareCategory");
    const cat = normCat(catEl?.value);
    const q = String(nameInput || "").trim().toLowerCase();
    if (!q) return;

    if (cat === "mb") {
      const list = getMbCandidates();
      const hit =
        list.find((m) => (m.canonicalName || m.title || "").toLowerCase() === q) ||
        list.find((m) => (m.canonicalName || m.title || "").toLowerCase().includes(q));
      if (!hit) return;
      const item = hit.specs ? hit : (await App.mbNormalizer.normalizeListings([hit]))[0];
      if (item && !isSelected("mb", item)) {
        state.mb.push({ ...item, compareId: getItemId(item) });
        state.category = "mb";
        saveState();
        updatePill();
        render();
      }
      return;
    }

    const bench = cat === "cpu" ? App.cpuBenchmarks : App.benchmarks;
    const list = bench?.list || [];
    const model =
      list.find((m) => m.name.toLowerCase() === q) ||
      list.find((m) => m.name.toLowerCase().includes(q));
    if (!model) return;

    if (cat === "cpu" && App.cpuSpecs?.prefetchSpecs) {
      await App.cpuSpecs.prefetchSpecs([model]);
    } else if (cat === "gpu" && App.gpuSpecs?.prefetchSpecs) {
      await App.gpuSpecs.prefetchSpecs([model]);
    }

    const specs = cat === "cpu"
      ? App.cpuSpecs?.resolveCpuSpecs(model.name, model.name)
      : App.gpuSpecs?.resolveSpecs(model.name, model.name, model.score, null);

    const synthetic = {
      compareId: `bench:${cat}:${model.name}`,
      canonicalName: model.name,
      title: `${model.name} (Benchmark Reference)`,
      brand: model.brand,
      source: cat === "cpu" ? "Geekbench" : "Technical City",
      price: 0,
      currency: "TMT",
      singleCoreScore: model.singleCoreScore ?? null,
      multiCoreScore: model.multiCoreScore ?? null,
      perfScore: model.score || 0,
      valueScore: 0,
      gbUrl: model.gbUrl || null,
      tcUrl: model.tcUrl || model.gbUrl || null,
      url: null,
      specs
    };

    if (!isSelected(cat, synthetic)) {
      state[cat].push(synthetic);
      state.category = cat;
      saveState();
      updatePill();
      render();
    }
  }

  function bestFlags(items, getter, mode = "max") {
    const vals = items.map(getter).map((v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null));
    const valid = vals.filter((v) => v !== null);
    if (valid.length < 2) return vals.map(() => false);
    const target = mode === "min" ? Math.min(...valid) : Math.max(...valid);
    return vals.map((v) => v !== null && v === target);
  }

  function render() {
    const container = $("compareContainer");
    const catEl = $("compareCategory");
    if (!container) return;
    if (catEl && catEl.value !== state.category) {
      catEl.value = state.category;
    }
    populateDatalist();

    const cat = normCat(state.category);
    const items = state[cat];
    const esc = App.uiHelpers?.esc || ((s) => String(s));

    if (!items.length) {
      container.innerHTML = `
        <div class="empty">
          <h3>No ${cat.toUpperCase()}s selected for comparison</h3>
          <p>Click <strong>⚖️ Compare</strong> on any ${cat.toUpperCase()} card, or search and add a model above.</p>
        </div>`;
      return;
    }

    const rows = cat === "mb"
      ? [
          { label: "Price", getNum: (i) => i.price, mode: "min", fmt: (i) => (i.price > 0 ? `${i.price.toLocaleString()} ${i.currency || "TMT"}` : "Reference") },
          { label: "Socket", fmt: (i) => i.specs?.socket || "—" },
          { label: "Chipset", fmt: (i) => i.specs?.chipset || "—" },
          { label: "Memory", fmt: (i) => i.specs?.ddr || "—" },
          { label: "Form Factor", fmt: (i) => i.specs?.formFactor || "—" },
          { label: "Wi-Fi", fmt: (i) => (i.specs?.wifi ? "Yes" : "No") },
          { label: "PCIe 5.0", fmt: (i) => (i.specs?.pcie5 ? "Yes" : "No") }
        ]
      : cat === "cpu"
      ? [
          { label: "Price", getNum: (i) => i.price, mode: "min", fmt: (i) => (i.price > 0 ? `${i.price.toLocaleString()} ${i.currency || "TMT"}` : "Reference") },
          { label: "Single-Core", getNum: (i) => i.singleCoreScore, mode: "max", fmt: (i) => (i.singleCoreScore ? i.singleCoreScore.toLocaleString() : "—") },
          { label: "Multi-Core", getNum: (i) => i.multiCoreScore, mode: "max", fmt: (i) => (i.multiCoreScore ? i.multiCoreScore.toLocaleString() : "—") },
          { label: "Gaming Score (Amdahl)", getNum: (i) => i.perfScore, mode: "max", fmt: (i) => (i.perfScore ? Math.round(i.perfScore).toLocaleString() : "—") },
          { label: "Value (Perf / Cost)", getNum: (i) => i.valueScore, mode: "max", fmt: (i) => (i.valueScore > 0 ? i.valueScore.toFixed(2) : "—") },
          { label: "Cores / Threads", getNum: (i) => i.specs?.cores, mode: "max", fmt: (i) => (i.specs?.cores ? `${i.specs.cores}C / ${i.specs.threads || "?"}T` : "—") },
          { label: "L3 Cache", getNum: (i) => i.specs?.cacheL3, mode: "max", fmt: (i) => (i.specs?.cacheL3 ? `${i.specs.cacheL3} MB` : "—") },
          { label: "TDP", getNum: (i) => i.specs?.tdp, mode: "min", fmt: (i) => (i.specs?.tdp ? `${i.specs.tdp}W` : "—") },
          { label: "Socket", fmt: (i) => i.specs?.socket || "—" },
          { label: "Architecture", fmt: (i) => i.specs?.arch || "—" },
          { label: "Memory", fmt: (i) => i.specs?.ddr || "—" },
          { label: "PCIe", fmt: (i) => i.specs?.pcie || "—" },
          { label: "Integrated GPU", fmt: (i) => (i.specs?.igpu ? (i.specs.igpuNote || "Yes") : "No") },
          { label: "Base / Boost Clock", fmt: (i) => (i.specs?.baseClock || i.specs?.boostClock ? `${i.specs.baseClock || "—"} / ${i.specs.boostClock || "—"}` : "—") },
          { label: "Release Year", getNum: (i) => i.specs?.releaseYear, mode: "max", fmt: (i) => (i.specs?.releaseYear ? String(i.specs.releaseYear) : "—") }
        ]
      : [
          { label: "Price", getNum: (i) => i.price, mode: "min", fmt: (i) => (i.price > 0 ? `${i.price.toLocaleString()} ${i.currency || "TMT"}` : "Reference") },
          { label: "Perf Score", getNum: (i) => i.perfScore, mode: "max", fmt: (i) => (i.perfScore ? i.perfScore.toFixed(1) : "—") },
          { label: "RT Score", getNum: (i) => i.specs?.rtScore, mode: "max", fmt: (i) => (i.specs?.rtScore ? i.specs.rtScore.toFixed(1) : "—") },
          { label: "Feature Score", getNum: (i) => i.specs?.featureScore, mode: "max", fmt: (i) => (i.specs?.featureScore ? i.specs.featureScore.toFixed(1) : "—") },
          { label: "Value (Perf / 1k)", getNum: (i) => i.valueScore, mode: "max", fmt: (i) => (i.valueScore > 0 ? i.valueScore.toFixed(2) : "—") },
          { label: "VRAM", getNum: (i) => i.specs?.vramGb, mode: "max", fmt: (i) => i.specs?.vramDisplay || "—" },
          { label: "Architecture", fmt: (i) => i.specs?.arch || "—" },
          { label: "Memory Bus", fmt: (i) => i.specs?.busWidth || "—" },
          { label: "TDP", getNum: (i) => i.specs?.tdp, mode: "min", fmt: (i) => (i.specs?.tdp ? `${i.specs.tdp}W` : "—") },
          { label: "CUDA / Shading Cores", getNum: (i) => i.specs?.cudaCores, mode: "max", fmt: (i) => (i.specs?.cudaCores ? i.specs.cudaCores.toLocaleString() : "—") },
          { label: "Ray Tracing Cores", getNum: (i) => i.specs?.rtCores, mode: "max", fmt: (i) => (i.specs?.rtCores ? String(i.specs.rtCores) : (i.specs?.hasRt ? "Yes" : "—")) },
          { label: "DLSS", fmt: (i) => (i.specs?.hasDlss ? "Yes" : "—") },
          { label: "Release Year", getNum: (i) => i.specs?.releaseYear, mode: "max", fmt: (i) => (i.specs?.releaseYear ? String(i.specs.releaseYear) : "—") }
        ];

    const headCols = items.map((item, idx) => {
      const id = getItemId(item);
      const benchUrl = cat === "cpu"
        ? (item.gbUrl || item.tcUrl || `https://browser.geekbench.com/search?q=${encodeURIComponent(item.canonicalName)}`)
        : (item.tcUrl || `https://technical.city/en/search?q=${encodeURIComponent(item.canonicalName)}`);
      return `
        <th>
          <div class="compare-col-head">
            ${item.image ? `<img class="compare-col-thumb" data-compare-img-idx="${idx}" src="${esc(item.image)}" alt="${esc(item.canonicalName)}" loading="lazy" referrerpolicy="no-referrer" title="Click to view full image" onerror="this.style.display='none'" />` : ""}
            <div class="compare-col-title">${esc(item.canonicalName)}</div>
            <div class="compare-col-sub">${esc(item.source)}${item.condition ? ` · ${esc(item.condition)}` : ""}</div>
            <div class="compare-col-actions">
              <a class="link" href="${esc(benchUrl)}" target="_blank" rel="noopener">${cat === "cpu" ? "Geekbench" : "TechCity"} ↗</a>
              ${item.url ? `<a class="link" href="${esc(item.url)}" target="_blank" rel="noopener">Listing ↗</a>` : ""}
              <button class="btn btn-secondary btn-sm btn-compare-remove" data-cat="${cat}" data-id="${esc(id)}">✕</button>
            </div>
          </div>
        </th>`;
    }).join("");

    const bodyRows = rows.map((row) => {
      const winners = row.getNum ? bestFlags(items, row.getNum, row.mode || "max") : items.map(() => false);
      const cells = items.map((item, idx) => {
        const cls = winners[idx] ? ' class="compare-best"' : "";
        return `<td${cls}>${esc(row.fmt(item))}</td>`;
      }).join("");
      return `<tr><th>${esc(row.label)}</th>${cells}</tr>`;
    }).join("");

    container.innerHTML = `
      <div class="compare-table-wrap">
        <table class="compare-table">
          <thead>
            <tr>
              <th>Spec / Metric</th>
              ${headCols}
            </tr>
          </thead>
          <tbody>
            ${bodyRows}
          </tbody>
        </table>
      </div>`;

    container.querySelectorAll(".btn-compare-remove").forEach((btn) => {
      btn.addEventListener("click", () => remove(btn.dataset.cat, btn.dataset.id));
    });
    container.querySelectorAll(".compare-col-thumb").forEach((img) => {
      img.addEventListener("click", () => {
        const item = items[Number(img.dataset.compareImgIdx)];
        if (item) App.openImageLightbox?.(item);
      });
    });
  }

  function initCompareTab() {
    loadState();
    updatePill();

    const catEl = $("compareCategory");
    const addInput = $("compareAddInput");
    const btnAdd = $("btnCompareAddModel");
    const btnClear = $("btnCompareClear");

    catEl?.addEventListener("change", () => {
      state.category = normCat(catEl.value);
      saveState();
      render();
    });

    btnAdd?.addEventListener("click", async () => {
      if (!addInput?.value.trim()) return;
      btnAdd.disabled = true;
      await addModelByName(addInput.value);
      addInput.value = "";
      btnAdd.disabled = false;
    });

    addInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        btnAdd?.click();
      }
    });

    btnClear?.addEventListener("click", () => clear(state.category));

    render();
  }

  App.compare = {
    toggle,
    isSelected,
    remove,
    clear,
    render,
    initCompareTab
  };
  App.renderCompareTab = render;
})((window.App = window.App || {}));
