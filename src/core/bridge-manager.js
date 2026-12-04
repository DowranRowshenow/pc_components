(function (App) {
  "use strict";

  const DEFAULT_CACHE_TTL = 2 * 60 * 60 * 1000; // 2 hours

  function parsePrice(text) {
    if (text === null || text === undefined) return null;
    const n = parseFloat(String(text).replace(/[^\d.,]/g, "").replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  function extractImageUrl(container, baseUrl, selector = "img") {
    if (!container) return null;
    const img = container.tagName === "IMG" ? container : container.querySelector(selector);
    if (!img) return null;
    const candidates = [
      img.getAttribute("data-src"),
      img.getAttribute("data-original"),
      img.getAttribute("data-lazy"),
      img.getAttribute("src")
    ];
    for (const raw of candidates) {
      const val = String(raw || "").trim();
      if (!val || /^data:image\/svg/i.test(val) || /src_holder|placeholder|lazy-image/i.test(val)) continue;
      try {
        return new URL(val, baseUrl).href;
      } catch {
        return val;
      }
    }
    return null;
  }

  /**
   * Create an isolated bridge manager for a hardware category (GPUs, CPUs, etc.).
   */
  function createBridgeManager({ configKey, cacheKey, cacheTtl = DEFAULT_CACHE_TTL }) {
    const registry = new Map();

    function getActiveSignature() {
      return getAll().filter((b) => b.enabled).map((b) => b.id).sort().join(",");
    }

    function loadStoreCache() {
      try {
        const raw = JSON.parse(localStorage.getItem(cacheKey) || "null");
        if (raw?.items?.length && Date.now() - raw.ts < cacheTtl) {
          if (!raw.activeIds || raw.activeIds !== getActiveSignature()) return null;
          return raw;
        }
      } catch { /* corrupt */ }
      return null;
    }

    function saveStoreCache(items) {
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), activeIds: getActiveSignature(), items }));
      } catch { /* quota */ }
    }

    function loadSavedConfig() {
      try { return JSON.parse(localStorage.getItem(configKey) || "{}"); } catch { return {}; }
    }

    function saveConfig() {
      const cfg = {};
      for (const [id, b] of registry.entries()) cfg[id] = { enabled: b.enabled, url: b.url };
      try { localStorage.setItem(configKey, JSON.stringify(cfg)); } catch { /* quota */ }
    }

    function register(bridge) {
      const saved = loadSavedConfig()[bridge.id];
      const legacySet = new Set(bridge.legacyUrls || []);
      const hasLegacyUrl = Boolean(saved?.url && legacySet.has(saved.url));
      const savedUrl = saved?.url && !hasLegacyUrl ? saved.url : bridge.defaultUrl;
      registry.set(bridge.id, {
        ...bridge,
        enabled: hasLegacyUrl ? (bridge.enabled ?? false) : (saved?.enabled ?? bridge.enabled ?? false),
        url: savedUrl
      });
    }

    function getAll() { return Array.from(registry.values()); }
    function getById(id) { return registry.get(id) || null; }

    function updateBridge(id, patch) {
      const b = registry.get(id);
      if (!b) return;
      Object.assign(b, patch);
      saveConfig();
    }

    async function fetchBridge(id, proxyBase = "") {
      const bridge = registry.get(id);
      if (!bridge) throw new Error(`Unknown bridge: ${id}`);
      const target = bridge.url || bridge.defaultUrl;
      if (typeof bridge.fetchListings === "function") {
        return bridge.fetchListings(proxyBase, target);
      }
      const url = proxyBase ? `${proxyBase}${encodeURIComponent(target)}` : target;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 22000);
      try {
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const html = await res.text();
        return bridge.parseHtml(html, target);
      } finally {
        clearTimeout(timer);
      }
    }

    async function testConnection(id, proxyBase = "") {
      const bridge = registry.get(id);
      if (!bridge) return { ok: false, error: "Not registered" };
      const target = bridge.url || bridge.defaultUrl;
      const url = proxyBase ? `${proxyBase}${encodeURIComponent(target)}` : target;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      try {
        const res = await fetch(url, { signal: ctrl.signal });
        return { ok: res.ok, code: res.status, error: res.ok ? null : `HTTP ${res.status}` };
      } catch (err) {
        return { ok: false, code: 0, error: err.name === "AbortError" ? "Timeout" : err.message };
      } finally {
        clearTimeout(timer);
      }
    }

    async function fetchAllActive(proxyBase = "") {
      const active = getAll().filter((b) => b.enabled);
      const rawResults = [];
      const errors = [];

      await Promise.all(
        active.map(async (b) => {
          try {
            const items = await fetchBridge(b.id, proxyBase);
            rawResults.push(...items);
          } catch (err) {
            errors.push({ id: b.id, name: b.name, error: err.message });
          }
        })
      );

      if (rawResults.length) saveStoreCache(rawResults);
      return { items: rawResults, errors, activeCount: active.length };
    }

    function loadFromStoreCache() {
      return loadStoreCache();
    }

    function parseManualInput(bridgeId, rawText) {
      const trimmed = rawText.trim();
      if (!trimmed) return [];
      if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
        try {
          const arr = Array.isArray(JSON.parse(trimmed)) ? JSON.parse(trimmed) : [JSON.parse(trimmed)];
          return arr.map((x) => ({
            title: String(x.title || x.name || "").trim(),
            price: parsePrice(x.price),
            currency: x.currency || "TMT",
            url: x.url || "#",
            source: x.source || bridgeId
          })).filter((x) => x.title && x.price);
        } catch { /* fall through */ }
      }
      const bridge = registry.get(bridgeId) || getAll()[0];
      return bridge ? bridge.parseHtml(trimmed, bridge.url || bridge.defaultUrl) : [];
    }

    function getAllDemoData() {
      return getAll()
        .filter((b) => b.enabled && typeof b.getDemoData === "function")
        .flatMap((b) => b.getDemoData());
    }

    function getAllDemoDataAll() {
      return getAll()
        .filter((b) => typeof b.getDemoData === "function")
        .flatMap((b) => b.getDemoData());
    }

    return {
      cacheKey,
      register, getAll, getById, updateBridge,
      fetchBridge, fetchAllActive, testConnection,
      parseManualInput, getAllDemoData, getAllDemoDataAll,
      loadFromStoreCache, parsePrice, extractImageUrl
    };
  }

  App.createBridgeManager = createBridgeManager;
  App.bridgeManager = createBridgeManager({
    configKey: "gpu_ranker_bridges_v2",
    cacheKey: "gpu_ranker_store_cache_v1"
  });
  App.cpuBridgeManager = createBridgeManager({
    configKey: "cpu_ranker_bridges_v1",
    cacheKey: "cpu_ranker_store_cache_v1"
  });
  App.mbBridgeManager = createBridgeManager({
    configKey: "mb_ranker_bridges_v1",
    cacheKey: "mb_ranker_store_cache_v1"
  });
})((window.App = window.App || {}));
