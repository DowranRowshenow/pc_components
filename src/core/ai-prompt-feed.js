(function (App) {
  "use strict";

  const DEFAULT_BATCH_SIZE = 25;
  const USAGE_KEY = "gpu_ranker_ai_usage_v1";
  const BUDGET_KEY = "gpu_ranker_ai_budget_v1";
  const ENDPOINTS_KEY = "gpu_ranker_ai_endpoints_v1";
  const ACTIVE_EP_KEY = "gpu_ranker_ai_active_ep_v1";
  const LEGACY_KEY = "gemini_api_key";

  const DEFAULT_DAILY_TOKENS = 1000000;
  const FREE_RPD_LIMIT = 1500;
  const FREE_TPM_LIMIT = 1000000;

  // ─── Extensible AI Provider Registry (Gemini active now) ──────────────────
  const PROVIDERS = {
    gemini: {
      id: "gemini",
      name: "Google Gemini",
      defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
      defaultModel: "gemini-flash-latest",
      models: [
        "gemini-flash-latest",
        "gemini-flash-lite-latest",
        "gemini-3.5-flash",
        "gemini-3.5-flash-lite",
        "gemini-3-flash-preview",
        "gemini-pro-latest"
      ],
      async listModels(baseUrl, apiKey) {
        const cleanBase = (baseUrl || this.defaultBaseUrl).replace(/\/+$/, "");
        const res = await fetch(`${cleanBase}/models?key=${encodeURIComponent(apiKey)}`, {
          signal: AbortSignal.timeout(12000)
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        return (data.models || [])
          .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
          .map((m) => m.name.replace(/^models\//, ""))
          .filter((n) => n.includes("gemini"));
      },
      async _postGenerate(cleanBase, model, apiKey, prompt, genConfig, timeoutMs) {
        const url = `${cleanBase}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        return fetch(url, {
          method: "POST",
          signal: AbortSignal.timeout(timeoutMs || 25000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: genConfig
          })
        });
      },
      async generate(ep, prompt, genConfig = {}) {
        const cleanBase = (ep.baseUrl || this.defaultBaseUrl).replace(/\/+$/, "");
        let model = ep.model || this.defaultModel;
        let res = await this._postGenerate(cleanBase, model, ep.apiKey, prompt, genConfig, ep.timeoutMs);

        // If the configured model returns 404 (deprecated/unavailable), auto-discover a live Flash model
        if (res.status === 404) {
          try {
            const live = await this.listModels(cleanBase, ep.apiKey);
            const preferred = [
              "gemini-flash-latest",
              "gemini-flash-lite-latest",
              "gemini-3.5-flash",
              "gemini-3-flash-preview"
            ].find((m) => live.includes(m)) || live.find((m) => /flash/i.test(m) && !/tts|image/i.test(m)) || live[0];
            if (preferred && preferred !== model) {
              model = preferred;
              res = await this._postGenerate(cleanBase, model, ep.apiKey, prompt, genConfig, ep.timeoutMs);
            }
          } catch { /* fall through to original error */ }
        }

        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          throw new Error(`Gemini HTTP ${res.status}${errText ? `: ${errText.slice(0, 160)}` : ""}`);
        }

        const data = await res.json();
        return {
          text: data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "",
          usage: data?.usageMetadata || null,
          usedModel: model
        };
      }
    }
  };

  const DEPRECATED_MODELS = new Set([
    "gemini-2.0-flash",
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite"
  ]);

  // ─── Multi-Endpoint User Storage ──────────────────────────────────────────
  function defaultEndpoints() {
    const legacyKey = (localStorage.getItem(LEGACY_KEY) || "").trim();
    return [
      {
        id: "ep_gemini_flash",
        label: "Gemini Flash Latest (Primary)",
        provider: "gemini",
        baseUrl: PROVIDERS.gemini.defaultBaseUrl,
        model: "gemini-flash-latest",
        apiKey: legacyKey,
        enabled: true
      },
      {
        id: "ep_gemini_lite",
        label: "Gemini Flash-Lite Latest (Fast)",
        provider: "gemini",
        baseUrl: PROVIDERS.gemini.defaultBaseUrl,
        model: "gemini-flash-lite-latest",
        apiKey: legacyKey,
        enabled: true
      }
    ];
  }

  function getEndpoints() {
    try {
      const raw = JSON.parse(localStorage.getItem(ENDPOINTS_KEY) || "null");
      if (Array.isArray(raw) && raw.length) {
        let migrated = false;
        const next = raw.map((ep) => {
          if (ep.provider === "gemini" && DEPRECATED_MODELS.has(ep.model)) {
            migrated = true;
            const isLite = /lite/i.test(ep.model);
            return {
              ...ep,
              model: isLite ? "gemini-flash-lite-latest" : "gemini-flash-latest",
              label: isLite ? "Gemini Flash-Lite Latest (Fast)" : "Gemini Flash Latest (Primary)"
            };
          }
          return ep;
        });
        if (migrated) saveEndpoints(next);
        return next;
      }
    } catch { /* ignore */ }
    const defs = defaultEndpoints();
    saveEndpoints(defs);
    return defs;
  }

  function saveEndpoints(list) {
    try {
      localStorage.setItem(ENDPOINTS_KEY, JSON.stringify(list));
    } catch { /* quota */ }
    document.dispatchEvent(new CustomEvent("ai:endpoints-updated"));
  }

  function getActiveEndpointId() {
    const eps = getEndpoints();
    const saved = localStorage.getItem(ACTIVE_EP_KEY);
    return eps.some((e) => e.id === saved) ? saved : eps[0]?.id || null;
  }

  function setActiveEndpoint(id) {
    localStorage.setItem(ACTIVE_EP_KEY, id);
    document.dispatchEvent(new CustomEvent("ai:endpoints-updated"));
  }

  function getActiveEndpoint() {
    const eps = getEndpoints();
    const id = getActiveEndpointId();
    return eps.find((e) => e.id === id) || eps[0] || null;
  }

  function addEndpoint(ep) {
    const eps = getEndpoints();
    const provider = PROVIDERS[ep.provider] || PROVIDERS.gemini;
    const item = {
      id: "ep_" + Date.now(),
      label: ep.label?.trim() || `${provider.name} (${ep.model || provider.defaultModel})`,
      provider: provider.id,
      baseUrl: (ep.baseUrl || provider.defaultBaseUrl).trim(),
      model: (ep.model || provider.defaultModel).trim(),
      apiKey: (ep.apiKey || "").trim(),
      enabled: ep.enabled !== false
    };
    eps.push(item);
    saveEndpoints(eps);
    return item;
  }

  function updateEndpoint(id, patch) {
    const eps = getEndpoints();
    const idx = eps.findIndex((e) => e.id === id);
    if (idx < 0) return;
    eps[idx] = { ...eps[idx], ...patch };
    saveEndpoints(eps);
  }

  function removeEndpoint(id) {
    let eps = getEndpoints().filter((e) => e.id !== id);
    if (!eps.length) eps = defaultEndpoints();
    saveEndpoints(eps);
  }

  // Build ordered candidates: active endpoint first, then other enabled endpoints with API keys
  function getOrderedCandidates(overrideKey = "") {
    const eps = getEndpoints();
    const activeId = getActiveEndpointId();
    const sorted = [
      ...eps.filter((e) => e.id === activeId),
      ...eps.filter((e) => e.id !== activeId && e.enabled)
    ];

    return sorted
      .map((e) => ({ ...e, apiKey: e.apiKey || overrideKey }))
      .filter((e) => e.enabled && e.apiKey);
  }

  async function runWithFallback(actionName, prompt, genConfig, overrideKey = "") {
    const candidates = getOrderedCandidates(overrideKey);
    if (!candidates.length) {
      throw new Error("No AI API key configured. Open Settings → AI Endpoints & Providers to add your key.");
    }

    let lastErr = null;
    for (const ep of candidates) {
      const adapter = PROVIDERS[ep.provider];
      if (!adapter) continue;
      try {
        const res = await adapter.generate(ep, prompt, genConfig);
        recordUsage(actionName, `${ep.label} (${ep.model})`, res.usage, true);
        return { ...res, endpoint: ep };
      } catch (err) {
        recordUsage(actionName, `${ep.label} (${ep.model})`, null, false);
        lastErr = err;
      }
    }
    throw lastErr || new Error("All configured AI endpoints failed.");
  }

  async function testEndpoint(id) {
    const ep = getEndpoints().find((e) => e.id === id);
    if (!ep) throw new Error("Endpoint not found");
    if (!ep.apiKey) throw new Error("API key is empty");
    const adapter = PROVIDERS[ep.provider];
    if (!adapter) throw new Error(`Unsupported provider: ${ep.provider}`);
    const res = await adapter.generate(ep, 'Reply with "OK"', { temperature: 0, maxOutputTokens: 10 });
    recordUsage("Endpoint Test", `${ep.label} (${ep.model})`, res.usage, true);
    return res;
  }

  async function fetchProviderModels(providerId, baseUrl, apiKey) {
    const adapter = PROVIDERS[providerId];
    if (!adapter?.listModels) return [];
    return adapter.listModels(baseUrl, apiKey);
  }

  // ─── Usage & Quota Telemetry ──────────────────────────────────────────────
  function loadUsageLog() {
    try {
      const arr = JSON.parse(localStorage.getItem(USAGE_KEY) || "[]");
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }

  function saveUsageLog(log) {
    try {
      localStorage.setItem(USAGE_KEY, JSON.stringify(log.slice(-200)));
    } catch { /* quota */ }
  }

  function getDailyTokenBudget() {
    const raw = Number(localStorage.getItem(BUDGET_KEY));
    return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_DAILY_TOKENS;
  }

  function setDailyTokenBudget(limit) {
    const val = Number(limit);
    if (Number.isFinite(val) && val >= 1000) {
      localStorage.setItem(BUDGET_KEY, String(Math.round(val)));
    }
  }

  function recordUsage(action, model, usageMeta, ok = true) {
    const promptTokens = Number(usageMeta?.promptTokenCount || 0);
    const outputTokens = Number(usageMeta?.candidatesTokenCount || 0);
    const totalTokens = Number(usageMeta?.totalTokenCount || promptTokens + outputTokens);

    const log = loadUsageLog();
    log.push({ ts: Date.now(), action, model, promptTokens, outputTokens, totalTokens, ok });
    saveUsageLog(log);
    document.dispatchEvent(new CustomEvent("ai:usage-updated"));
  }

  function clearUsage() {
    localStorage.removeItem(USAGE_KEY);
    document.dispatchEvent(new CustomEvent("ai:usage-updated"));
  }

  function getUsageStats() {
    const log = loadUsageLog();
    const now = Date.now();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const dayStartMs = startOfDay.getTime();
    const minuteAgoMs = now - 60 * 1000;

    let totalPrompt = 0, totalOutput = 0, totalTokens = 0;
    let todayTokens = 0, todayRequests = 0, minuteTokens = 0;

    for (const entry of log) {
      totalPrompt += entry.promptTokens || 0;
      totalOutput += entry.outputTokens || 0;
      totalTokens += entry.totalTokens || 0;
      if (entry.ts >= dayStartMs) { todayTokens += entry.totalTokens || 0; todayRequests += 1; }
      if (entry.ts >= minuteAgoMs) { minuteTokens += entry.totalTokens || 0; }
    }

    const dailyBudget = getDailyTokenBudget();
    const remainingTokens = Math.max(0, dailyBudget - todayTokens);
    const remainingPct = dailyBudget > 0 ? Math.max(0, Math.min(100, (remainingTokens / dailyBudget) * 100)) : 0;
    const remainingRpd = Math.max(0, FREE_RPD_LIMIT - todayRequests);
    const remainingRpdPct = Math.max(0, Math.min(100, (remainingRpd / FREE_RPD_LIMIT) * 100));

    return {
      totalCalls: log.length,
      totalPrompt,
      totalOutput,
      totalTokens,
      todayTokens,
      todayRequests,
      minuteTokens,
      dailyBudget,
      remainingTokens,
      remainingPct,
      freeRpdLimit: FREE_RPD_LIMIT,
      remainingRpd,
      remainingRpdPct,
      freeTpmLimit: FREE_TPM_LIMIT,
      history: [...log].reverse()
    };
  }

  // ─── Prompt Builders & Runners ────────────────────────────────────────────
  function buildBatchPrompt(titles, catalogNames, category = "gpu") {
    const numbered = titles.map((t, i) => `${i}: ${JSON.stringify(t)}`).join("\n");
    const catalog = catalogNames.join(", ");

    return [
      `You are a PC hardware data normalizer for ${category.toUpperCase()} store listings.`,
      `Normalize each messy listing title into an exact canonical model from the ALLOWED_MODELS list below.`,
      ``,
      `Rules:`,
      `- Expand shorthand: "1660s" -> "GTX 1660 Super", "2060s" -> "RTX 2060 Super", "5070ti" -> "RTX 5070 Ti", "RX5700XT" -> "RX 5700 XT".`,
      `- Detect condition: "б/у", "used", "b/u", "ulanylan" => "used", otherwise "new".`,
      `- Detect pcBundleOnly: true if title mentions "только в сборе", "с ПК", "bundle only", "diňe PK bilen".`,
      `- Set canonicalName to "UNKNOWN" if no model from ALLOWED_MODELS matches.`,
      `- Return a JSON array with one object per input index.`,
      ``,
      `ALLOWED_MODELS:`,
      catalog,
      ``,
      `INPUT_TITLES:`,
      numbered,
      ``,
      `OUTPUT_SCHEMA (JSON array):`,
      `[{"index": 0, "canonicalName": "...", "vramGb": 8, "condition": "new", "pcBundleOnly": false, "confidence": 0.95}]`
    ].join("\n");
  }

  async function callGeminiBatch(titles, catalogNames, apiKey = "", options = {}) {
    const prompt = buildBatchPrompt(titles, catalogNames, options.category || "gpu");
    const { text } = await runWithFallback(
      "Batch Normalize",
      prompt,
      { temperature: 0, responseMimeType: "application/json" },
      apiKey
    );
    if (!text) return [];
    try {
      const parsed = JSON.parse(text);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      const cleaned = text.replace(/^```json\s*|\s*```$/g, "").trim();
      const parsed = JSON.parse(cleaned);
      return Array.isArray(parsed) ? parsed : [];
    }
  }

  async function resolveBatch(titles, apiKey = "", options = {}) {
    const resolved = new Map();
    if (!titles.length || !getOrderedCandidates(apiKey).length) return resolved;

    const catalog = App.benchmarks.list;
    const catalogNames = catalog.map((g) => g.name);
    const byLowerName = new Map(catalog.map((g) => [g.name.toLowerCase(), g]));
    const batchSize = options.batchSize || DEFAULT_BATCH_SIZE;

    for (let i = 0; i < titles.length; i += batchSize) {
      const chunk = titles.slice(i, i + batchSize);
      try {
        const items = await callGeminiBatch(chunk, catalogNames, apiKey, options);
        for (const item of items) {
          const idx = Number(item?.index);
          const originalTitle = chunk[idx];
          if (!originalTitle) continue;
          const rawName = String(item.canonicalName || "").trim();
          if (!rawName || rawName.toUpperCase() === "UNKNOWN") continue;

          const gpu = byLowerName.get(rawName.toLowerCase()) || App.benchmarks.matchRegex(rawName);
          if (gpu) {
            resolved.set(originalTitle, {
              gpu,
              vramGb: Number(item.vramGb) || null,
              condition: item.condition === "used" ? "used" : "new",
              pcBundleOnly: Boolean(item.pcBundleOnly),
              confidence: Number(item.confidence) || 0.9
            });
          }
        }
      } catch (err) {
        if (typeof options.onError === "function") options.onError(err);
      }
    }
    return resolved;
  }

  async function generateSummary(items, apiKey = "", lang = "en") {
    if (!items.length) throw new Error("No GPU listings loaded to summarize.");
    const langNames = { en: "English", ru: "Russian", tm: "Turkmen", tr: "Turkish" };
    const targetLang = langNames[lang] || "English";

    const compact = items.slice(0, 30).map((it) => ({
      model: it.canonicalName,
      rawTitle: it.title,
      priceTMT: it.price,
      perfScore: it.perfScore,
      valuePer1k: Number(it.valueScore.toFixed(2)),
      source: it.source
    }));

    const prompt = [
      `Analyze these PC GPU store listings and write a concise, practical buying guide in ${targetLang}.`,
      `Highlight:`,
      `1. Best Value (Performance / Price) pick and why.`,
      `2. Best Budget pick (under 4000 TMT) and Best High-End pick.`,
      `3. Watchouts (e.g. used cards "Б/У", or "только в сборе с ПК" / PC-bundle-only restrictions).`,
      `Keep it under 180 words using clear bullet points.`,
      ``,
      `DATA:`,
      JSON.stringify(compact)
    ].join("\n");

    const res = await runWithFallback(
      "AI Summary",
      prompt,
      { temperature: 0.3, maxOutputTokens: 600 },
      apiKey
    );
    if (!res.text) throw new Error("Empty summary returned by AI endpoint.");
    return res;
  }

  App.aiPromptFeed = {
    PROVIDERS,
    getEndpoints,
    saveEndpoints,
    getActiveEndpointId,
    setActiveEndpoint,
    getActiveEndpoint,
    addEndpoint,
    updateEndpoint,
    removeEndpoint,
    testEndpoint,
    fetchProviderModels,
    hasConfiguredEndpoint: (overrideKey = "") => getOrderedCandidates(overrideKey).length > 0,
    buildBatchPrompt,
    callGeminiBatch,
    resolveBatch,
    generateSummary,
    getUsageStats,
    getDailyTokenBudget,
    setDailyTokenBudget,
    clearUsage
  };
})((window.App = window.App || {}));
