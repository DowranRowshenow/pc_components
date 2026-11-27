(function (App) {
  "use strict";

  const STORE_CACHE_KEY = "gpu_ranker_store_cache_v1";
  const STORE_CACHE_TTL = 2 * 60 * 60 * 1000; // 2 hours

  function loadStoreCache() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_CACHE_KEY) || "null");
      if (raw?.items?.length && Date.now() - raw.ts < STORE_CACHE_TTL) return raw;
    } catch { /* corrupt */ }
    return null;
  }

  function saveStoreCache(items) {
    try {
      localStorage.setItem(STORE_CACHE_KEY, JSON.stringify({ ts: Date.now(), items }));
    } catch { /* quota */ }
  }

  const CONFIG_KEY = "gpu_ranker_bridges_v2";
  const registry = new Map();

  function loadSavedConfig() {
    try { return JSON.parse(localStorage.getItem(CONFIG_KEY) || "{}"); } catch { return {}; }
  }

  function saveConfig() {
    const cfg = {};
    for (const [id, b] of registry.entries()) cfg[id] = { enabled: b.enabled, url: b.url };
    try { localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg)); } catch { /* quota */ }
  }

  function register(bridge) {
    const saved = loadSavedConfig()[bridge.id];
    registry.set(bridge.id, {
      ...bridge,
      enabled: saved?.enabled ?? bridge.enabled ?? false,
      url: saved?.url ?? bridge.defaultUrl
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

  function parsePrice(text) {
    if (text === null || text === undefined) return null;
    const n = parseFloat(String(text).replace(/[^\d.,]/g, "").replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  // ─── Fetch a single bridge ────────────────────────────────────────────────
  async function fetchBridge(id, proxyBase = "") {
    const bridge = registry.get(id);
    if (!bridge) throw new Error(`Unknown bridge: ${id}`);
    const target = bridge.url || bridge.defaultUrl;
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

  // ─── Test a bridge connection ─────────────────────────────────────────────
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

  // ─── Fetch all enabled bridges, with store cache ──────────────────────────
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

  // ─── Load from store cache ────────────────────────────────────────────────
  function loadFromStoreCache() {
    return loadStoreCache();
  }

  // ─── Parse manual import ─────────────────────────────────────────────────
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

  // Export also from ALL bridges (for demo that shows something from all)
  function getAllDemoDataAll() {
    return getAll()
      .filter((b) => typeof b.getDemoData === "function")
      .flatMap((b) => b.getDemoData());
  }

  App.bridgeManager = {
    register, getAll, getById, updateBridge,
    fetchBridge, fetchAllActive, testConnection,
    parseManualInput, getAllDemoData, getAllDemoDataAll,
    loadFromStoreCache, parsePrice
  };
})((window.App = window.App || {}));
