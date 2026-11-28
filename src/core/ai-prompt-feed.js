(function (App) {
  "use strict";

  const DEFAULT_BATCH_SIZE = 25;
  const USAGE_KEY = "gpu_ranker_ai_usage_v1";
  const ENDPOINTS_KEY = "gpu_ranker_ai_endpoints_v1";
  const ACTIVE_EP_KEY = "gpu_ranker_ai_active_ep_v1";
  const LEGACY_KEY = "gemini_api_key";

  // Official Gemini API Free Tier rate limits (API does not expose remote balance)
  const FREE_RPD_LIMIT = 1500;
  const FREE_RPM_LIMIT = 15;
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
      async _postGenerate(cleanBase, model, apiKey, payload, genConfig, timeoutMs) {
        const url = `${cleanBase}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const body = typeof payload === "string"
          ? { contents: [{ parts: [{ text: payload }] }], generationConfig: genConfig }
          : {
            contents: payload.contents,
            ...(payload.systemInstruction
              ? { system_instruction: { parts: [{ text: payload.systemInstruction }] } }
              : {}),
            generationConfig: genConfig
          };

        return fetch(url, {
          method: "POST",
          signal: AbortSignal.timeout(timeoutMs || 30000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body)
        });
      },
      async generate(ep, promptOrPayload, genConfig = {}) {
        const cleanBase = (ep.baseUrl || this.defaultBaseUrl).replace(/\/+$/, "");
        let model = ep.model || this.defaultModel;
        let res = await this._postGenerate(cleanBase, model, ep.apiKey, promptOrPayload, genConfig, ep.timeoutMs);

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
              res = await this._postGenerate(cleanBase, model, ep.apiKey, promptOrPayload, genConfig, ep.timeoutMs);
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

  // Build ordered candidates: preferred or active endpoint first, then other enabled endpoints with API keys
  function getOrderedCandidates(overrideKey = "", preferredEndpointId = null, allowFailover = true) {
    const eps = getEndpoints();
    const targetId = preferredEndpointId && preferredEndpointId !== "auto"
      ? preferredEndpointId
      : getActiveEndpointId();

    const primary = eps.filter((e) => e.id === targetId);
    const others = allowFailover ? eps.filter((e) => e.id !== targetId && e.enabled) : [];
    const sorted = [...primary, ...others];

    return sorted
      .map((e) => ({ ...e, apiKey: e.apiKey || overrideKey }))
      .filter((e) => (e.id === preferredEndpointId ? Boolean(e.apiKey) : e.enabled && e.apiKey));
  }

  async function runWithFallback(actionName, payload, genConfig, overrideKey = "", opts = {}) {
    const candidates = getOrderedCandidates(
      overrideKey,
      opts.preferredEndpointId || null,
      opts.allowFailover !== false
    );
    if (!candidates.length) {
      throw new Error("No AI API key configured. Open Settings → AI Endpoints & Providers to add your key.");
    }

    let lastErr = null;
    for (const ep of candidates) {
      const adapter = PROVIDERS[ep.provider];
      if (!adapter) continue;
      try {
        const res = await adapter.generate(ep, payload, genConfig);
        const usedModel = res.usedModel || ep.model;
        recordUsage(actionName, `${ep.label} (${usedModel})`, res.usage, true);
        return { ...res, usedModel, endpoint: ep };
      } catch (err) {
        recordUsage(actionName, `${ep.label} (${ep.model})`, null, false);
        lastErr = err;
      }
    }
    throw lastErr || new Error("All configured AI endpoints failed.");
  }

  async function runChatWithFallback(messages, options = {}) {
    const contents = messages
      .filter((m) => m && m.text && !m.error)
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.text }]
      }));

    if (!contents.length) throw new Error("Cannot send empty chat message.");

    return runWithFallback(
      options.actionName || "AI Chat",
      {
        contents,
        systemInstruction: options.systemInstruction || ""
      },
      options.genConfig || { temperature: 0.4, maxOutputTokens: 1500 },
      options.overrideKey || "",
      {
        preferredEndpointId: options.endpointId || null,
        allowFailover: options.allowFailover !== false
      }
    );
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

  function calcQuota(used, limit) {
    const remaining = Math.max(0, limit - used);
    const remainingPct = limit > 0 ? Math.max(0, Math.min(100, (remaining / limit) * 100)) : 0;
    return { used, limit, remaining, remainingPct };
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
    let todayTokens = 0, todayRequests = 0;
    let minuteTokens = 0, minuteRequests = 0;

    for (const entry of log) {
      totalPrompt += entry.promptTokens || 0;
      totalOutput += entry.outputTokens || 0;
      totalTokens += entry.totalTokens || 0;
      if (entry.ts >= dayStartMs) { todayTokens += entry.totalTokens || 0; todayRequests += 1; }
      if (entry.ts >= minuteAgoMs) { minuteTokens += entry.totalTokens || 0; minuteRequests += 1; }
    }

    const rpd = calcQuota(todayRequests, FREE_RPD_LIMIT);
    const rpm = calcQuota(minuteRequests, FREE_RPM_LIMIT);
    const tpm = calcQuota(minuteTokens, FREE_TPM_LIMIT);

    return {
      totalCalls: log.length,
      totalPrompt,
      totalOutput,
      totalTokens,
      todayTokens,
      todayRequests,
      minuteTokens,
      minuteRequests,
      freeRpdLimit: FREE_RPD_LIMIT,
      usedRpd: rpd.used,
      remainingRpd: rpd.remaining,
      remainingRpdPct: rpd.remainingPct,
      freeRpmLimit: FREE_RPM_LIMIT,
      usedRpm: rpm.used,
      remainingRpm: rpm.remaining,
      remainingRpmPct: rpm.remainingPct,
      freeTpmLimit: FREE_TPM_LIMIT,
      usedTpm: tpm.used,
      remainingTpm: tpm.remaining,
      remainingTpmPct: tpm.remainingPct,
      history: [...log].reverse()
    };
  }

  // ─── Prompt Builders & Runners ────────────────────────────────────────────
  function buildBatchPrompt(titles, catalogNames, category = "gpu") {
    const numbered = titles.map((t, i) => `${i}: ${JSON.stringify(t)}`).join("\n");
    const catalog = catalogNames.join(", ");
    const isCpu = category === "cpu";
    const shorthandRule = isCpu
      ? `- Expand shorthand: "12400f" -> "Intel Core i5-12400F", "14700k" -> "Intel Core i7-14700K", "R5 5600X" -> "AMD Ryzen 5 5600X", "7800x3d" -> "AMD Ryzen 7 7800X3D".`
      : `- Expand shorthand: "1660s" -> "GTX 1660 Super", "2060s" -> "RTX 2060 Super", "5070ti" -> "RTX 5070 Ti", "RX5700XT" -> "RX 5700 XT".`;
    const schemaExample = isCpu
      ? `[{"index": 0, "canonicalName": "...", "condition": "new", "pcBundleOnly": false, "confidence": 0.95}]`
      : `[{"index": 0, "canonicalName": "...", "vramGb": 8, "condition": "new", "pcBundleOnly": false, "confidence": 0.95}]`;

    return [
      `You are a PC hardware data normalizer for ${category.toUpperCase()} store listings.`,
      `Normalize each messy listing title into an exact canonical model from the ALLOWED_MODELS list below.`,
      ``,
      `Rules:`,
      shorthandRule,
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
      schemaExample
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

    const bench = options.benchmarks || App.benchmarks;
    const catalog = bench.list;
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

          const matched = byLowerName.get(rawName.toLowerCase()) || bench.matchRegex(rawName);
          if (matched) {
            resolved.set(originalTitle, {
              gpu: matched,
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

  async function generateSummary(items, apiKey = "", lang = "en", category = "gpu") {
    const label = category === "cpu" ? "CPU" : "GPU";

    if (!items.length) {
      throw new Error(`No ${label} listings loaded to summarize.`);
    }

    const langNames = {
      en: "English",
      ru: "Russian",
      tm: "Turkmen",
      tr: "Turkish"
    };

    const targetLang = langNames[lang] || "English";

    const compact = items
      .slice(0, 50)
      .map((it) => ({
        model: it.canonicalName,
        rawTitle: it.title,
        priceTMT: it.price,
        performanceScore: it.perfScore,
        valueScore: Number(it.valueScore.toFixed(2)),
        condition: it.condition || "new",
        source: it.source,
        bundleOnly: Boolean(it.pcBundleOnly)
      }));

    const prompt = `
You are a professional PC hardware reviewer combining the style of Hardware Unboxed, Gamers Nexus, and Technical City.

Analyze the provided ${label} marketplace data and create a practical buying guide.

IMPORTANT RULES:
- Write in ${targetLang}.
- Be honest and opinionated.
- Do not simply repeat the raw data.
- Recommend actual products.
- Mention exact model names.
- Prefer real value over marketing.
- If something is overpriced, say so.
- Consider performance, price, condition, and value score.
- Used products must be evaluated separately from new products.
- Penalize bundle-only listings.
- Keep the guide under 300 words.
- Use markdown headings and bullets.

Output structure:

# ${label} Buying Guide

## 🏆 Best Overall
Choose the best balanced option for most buyers.

## 💰 Best Value
Choose the highest performance-per-money option.

## 🔥 Best High-End
Choose the strongest premium option regardless of price.

## 🎯 Best Budget
Choose the best affordable option.

## ⚠️ Things To Avoid
List overpriced, outdated, suspicious, poor-value, bundle-only, or used listings that deserve caution.

## 📈 Market Observations
Provide 2-5 short observations based on the market data.

Scoring guidance:
⭐⭐⭐⭐⭐ Exceptional Buy
⭐⭐⭐⭐ Good Buy
⭐⭐⭐ Average
⭐⭐ Poor Value
⭐ Avoid

DATA:
${JSON.stringify(compact, null, 2)}
`;

    const res = await runWithFallback(
      "AI Summary",
      prompt,
      {
        temperature: 0.4,
        maxOutputTokens: 900
      },
      apiKey
    );

    if (!res.text) {
      throw new Error("Empty summary returned by AI endpoint.");
    }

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
    getOrderedCandidates,
    hasConfiguredEndpoint: (overrideKey = "") => getOrderedCandidates(overrideKey).length > 0,
    buildBatchPrompt,
    callGeminiBatch,
    resolveBatch,
    generateSummary,
    runChatWithFallback,
    getUsageStats,
    clearUsage
  };
})((window.App = window.App || {}));
