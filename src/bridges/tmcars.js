(function (App) {
  "use strict";

  const { parsePrice, extractImageUrl } = App.bridgeManager;
  const DESC_CACHE_KEY = "tmcars_desc_cache_v1";
  const DESC_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 h
  const MAX_PAGES = 6; // up to 6 * 40 = 240 listings per sync
  const MAX_DETAIL_HYDRATE = 24;

  function loadDescCache() {
    try {
      const raw = JSON.parse(localStorage.getItem(DESC_CACHE_KEY) || "{}");
      const now = Date.now();
      const valid = {};
      for (const [id, entry] of Object.entries(raw)) {
        if (entry?.desc && now - (entry.ts || 0) < DESC_CACHE_TTL) valid[id] = entry;
      }
      return valid;
    } catch {
      return {};
    }
  }

  function saveDescCache(cache) {
    try {
      const entries = Object.entries(cache).slice(-300);
      localStorage.setItem(DESC_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch { /* quota */ }
  }

  /**
   * Scan balanced JSON array/object from an unescaped Next.js RSC string slice.
   */
  function sliceBalancedJson(str, openChar, closeChar) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (esc) { esc = false; continue; }
      if (ch === "\\") { esc = true; continue; }
      if (ch === "\"") { inStr = !inStr; continue; }
      if (!inStr) {
        if (ch === openChar) depth++;
        else if (ch === closeChar) {
          depth--;
          if (depth === 0) return str.slice(0, i + 1);
        }
      }
    }
    return null;
  }

  /**
   * Extract initialItems, totalCount, perPage, and dynamic Next-Action loadMore metadata from TMCars HTML.
   */
  function extractRscState(html) {
    const marker = '\\"initialItems\\":[';
    const start = html.indexOf(marker);
    if (start < 0) return null;

    const rawFromArr = html.slice(start + marker.length - 1);
    const scriptEnd = rawFromArr.indexOf("])</script>");
    const chunk = (scriptEnd > 0 ? rawFromArr.slice(0, scriptEnd) : rawFromArr.slice(0, 120000))
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, "\\");

    const arrStr = sliceBalancedJson(chunk, "[", "]");
    if (!arrStr) return null;

    let items = [];
    try {
      items = JSON.parse(arrStr);
    } catch {
      return null;
    }

    const after = chunk.slice(arrStr.length, arrStr.length + 1200);
    const totalCount = Number(after.match(/"totalCount"\s*:\s*(\d+)/)?.[1] || items.length);
    const perPage = Number(after.match(/"perPage"\s*:\s*(\d+)/)?.[1] || 40);
    const loadMoreRef = after.match(/"loadMore"\s*:\s*"\$h([a-z0-9]+)"/i)?.[1] || null;

    let actionInfo = null;
    if (loadMoreRef) {
      const refMarker = `${loadMoreRef}:{"id":"`;
      const refIdx = html.indexOf(refMarker);
      if (refIdx >= 0) {
        const refSlice = html.slice(refIdx, refIdx + 400);
        const actionId = refSlice.match(/"id":"([a-f0-9]+)"/i)?.[1] || null;
        const boundId = refSlice.match(/"bound":"\$@([a-z0-9]+)"/i)?.[1] || null;
        if (actionId && boundId) {
          const boundIdx = html.indexOf(`\n${boundId}:[`);
          const boundStart = boundIdx >= 0 ? boundIdx + 1 : html.indexOf(`${boundId}:[`);
          if (boundStart >= 0) {
            const rawArgs = html.slice(boundStart + boundId.length + 1, boundStart + boundId.length + 2000);
            const argsArrStr = sliceBalancedJson(rawArgs, "[", "]");
            if (argsArrStr) {
              try {
                const normalized = argsArrStr.replace(/"\$undefined"/g, "null");
                const parsedArgs = JSON.parse(normalized);
                const filterObj = parsedArgs[0] && typeof parsedArgs[0] === "object" ? parsedArgs[0] : null;
                if (filterObj) {
                  for (const k of Object.keys(filterObj)) {
                    if (filterObj[k] === null) delete filterObj[k];
                  }
                  actionInfo = {
                    actionId,
                    filter: filterObj,
                    locale: typeof parsedArgs[2] === "string" ? parsedArgs[2] : "ru"
                  };
                }
              } catch { /* ignore malformed bound args */ }
            }
          }
        }
      }
    }

    return { items, totalCount, perPage, actionInfo };
  }

  function normalizeRawItems(rawList, baseUrl) {
    let origin = "https://tmcars.info";
    try { origin = new URL(baseUrl).origin; } catch { /* keep default */ }

    const out = [];
    const seen = new Set();
    for (const row of rawList || []) {
      const title = String(row?.name || "").replace(/\s+/g, " ").trim();
      const price = typeof row?.price === "number" ? row.price : parsePrice(row?.price);
      if (!title || !price || price <= 0) continue;

      let url = String(row?.href || baseUrl);
      if (url.startsWith("/")) url = origin + url;
      const key = String(row?.id || url);
      if (seen.has(key)) continue;
      seen.add(key);

      let image = row?.image ? String(row.image).trim() : null;
      if (image && image.startsWith("/")) image = origin + image;

      out.push({
        id: row?.id ? String(row.id) : null,
        title,
        price,
        currency: "TMT",
        url,
        image,
        source: "tmcars",
        description: String(row?.description || "").replace(/\s+/g, " ").trim(),
        cityName: row?.cityName || "",
        elapsedTime: row?.elapsedTime || "",
        needsAiAnalysis: true,
        needsAiFilter: true
      });
    }
    return out;
  }

  /**
   * Parse single TMCars HTML page (RSC payload first, DOM card fallback for pasted HTML).
   */
  function parseTmcarsHtml(html, baseUrl) {
    const rsc = extractRscState(html);
    if (rsc?.items?.length) {
      return normalizeRawItems(rsc.items, baseUrl);
    }

    const doc = new DOMParser().parseFromString(html, "text/html");
    const cards = doc.querySelectorAll("ul.grid > li");
    const raw = [];
    for (const li of cards) {
      const link = li.querySelector("a[href*='/others/'] p")?.closest("a") || li.querySelector("a[href*='/others/']");
      const titleEl = li.querySelector("a p.font-bold") || li.querySelector("p.font-bold");
      const priceEl = li.querySelector(".text-text-secondary.font-bold");
      const descEl = li.querySelector("p.line-clamp-2:not(.font-bold)");
      raw.push({
        href: link?.getAttribute("href") || baseUrl,
        name: titleEl?.textContent?.trim() || "",
        price: parsePrice(priceEl?.textContent),
        description: descEl?.textContent?.trim() || "",
        image: extractImageUrl?.(li, baseUrl) || null
      });
    }
    return normalizeRawItems(raw, baseUrl);
  }

  function parseActionItems(text) {
    for (const line of String(text || "").split("\n")) {
      const colon = line.indexOf(":");
      if (colon <= 0) continue;
      const payload = line.slice(colon + 1).trim();
      if (!payload.startsWith("{") || !payload.includes('"items"')) continue;
      try {
        const parsed = JSON.parse(payload);
        if (Array.isArray(parsed?.items)) return parsed.items;
      } catch { /* try next line */ }
    }
    return [];
  }

  async function fetchLoadMorePage(proxyBase, targetUrl, actionInfo, offset, perPage) {
    const reqUrl = proxyBase ? `${proxyBase}${encodeURIComponent(targetUrl)}` : targetUrl;
    const body = JSON.stringify([
      { ...actionInfo.filter, offset, max: perPage, forceMax: true },
      Date.now(),
      actionInfo.locale || "ru",
      offset
    ]);
    const res = await fetch(reqUrl, {
      method: "POST",
      signal: AbortSignal.timeout(20000),
      headers: {
        "Accept": "text/x-component",
        "Content-Type": "text/plain;charset=UTF-8",
        "Next-Action": actionInfo.actionId
      },
      body
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseActionItems(await res.text());
  }

  async function hydrateTruncatedDescriptions(items, proxyBase) {
    const cache = loadDescCache();
    let cacheDirty = false;

    const toFetch = [];
    for (const item of items) {
      if (!item.id) continue;
      if (cache[item.id]?.desc) {
        item.description = cache[item.id].desc;
        continue;
      }
      if (
        item.description.endsWith("...") &&
        !/\b(\u043a\u0443\u043f\u043b\u044e|\u043a\u0443\u043f\u0438\u043c|\u043f\u043e\u043a\u0443\u043f\u0430\u0435\u043c|satyn\s*al)/i.test(item.title)
      ) {
        toFetch.push(item);
      }
    }

    const targets = toFetch.slice(0, MAX_DETAIL_HYDRATE);
    const BATCH = 6;
    for (let i = 0; i < targets.length; i += BATCH) {
      const slice = targets.slice(i, i + BATCH);
      await Promise.all(
        slice.map(async (item) => {
          try {
            const reqUrl = proxyBase ? `${proxyBase}${encodeURIComponent(item.url)}` : item.url;
            const res = await fetch(reqUrl, { signal: AbortSignal.timeout(12000) });
            if (!res.ok) return;
            const dHtml = await res.text();
            const doc = new DOMParser().parseFromString(dHtml, "text/html");
            const fullDesc = doc.querySelector("p.whitespace-pre-line")?.textContent?.replace(/\s+/g, " ").trim();
            if (fullDesc) {
              item.description = fullDesc;
              cache[item.id] = { ts: Date.now(), desc: fullDesc };
              cacheDirty = true;
            }
          } catch { /* keep preview description */ }
        })
      );
    }

    if (cacheDirty) saveDescCache(cache);
  }

  function createTmcarsFetcher(opts = {}) {
    const maxPages = opts.maxPages || MAX_PAGES;
    const hydrateDetails = opts.hydrateDetails !== false;

    return async function fetchListings(proxyBase, targetUrl) {
      const reqUrl = proxyBase ? `${proxyBase}${encodeURIComponent(targetUrl)}` : targetUrl;
      const res = await fetch(reqUrl, { signal: AbortSignal.timeout(22000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();

      const rsc = extractRscState(html);
      if (!rsc) return parseTmcarsHtml(html, targetUrl);

      const allRaw = [...(rsc.items || [])];
      const perPage = Math.max(10, rsc.perPage || 40);
      const totalPages = Math.min(maxPages, Math.ceil((rsc.totalCount || allRaw.length) / perPage));

      if (rsc.actionInfo && totalPages > 1) {
        const offsets = [];
        for (let pg = 2; pg <= totalPages; pg++) offsets.push((pg - 1) * perPage);

        const BATCH = 2;
        for (let i = 0; i < offsets.length; i += BATCH) {
          const chunk = offsets.slice(i, i + BATCH);
          const pages = await Promise.all(
            chunk.map((off) =>
              fetchLoadMorePage(proxyBase, targetUrl, rsc.actionInfo, off, perPage).catch(() => [])
            )
          );
          let stop = false;
          for (const pgItems of pages) {
            allRaw.push(...pgItems);
            if (pgItems.length < perPage) stop = true;
          }
          if (stop) break;
        }
      }

      const items = normalizeRawItems(allRaw, targetUrl);
      if (hydrateDetails && items.length) {
        await hydrateTruncatedDescriptions(items, proxyBase);
      }
      return items;
    };
  }

  function getDemoData() {
    return [
      {
        id: "demo_tmc_1",
        title: "RTX 3080 TUF GAMING 10G",
        price: 12500,
        currency: "TMT",
        url: "https://tmcars.info/others/all/kompyuternaya-tehnika/komplektuyuschie-i-zapcasti?city=all&opts.pc_part_gornush=ppg_wideokarta",
        source: "tmcars",
        description: "RTX 3080 TUF GAMING 10G в отличном состоянии",
        needsAiAnalysis: true,
        needsAiFilter: true
      },
      {
        id: "demo_tmc_2",
        title: "Видеокарты",
        price: 200,
        currency: "TMT",
        url: "https://tmcars.info/others/all/kompyuternaya-tehnika/komplektuyuschie-i-zapcasti?city=all&opts.pc_part_gornush=ppg_wideokarta",
        source: "tmcars",
        description: "AMD R7 250 GDDR5 2GB 128BIT-550 Манат GT 730 4GB 128BIT DDR3-500 Манат",
        needsAiAnalysis: true,
        needsAiFilter: true
      }
    ];
  }

  App.parseTmcarsHtml = parseTmcarsHtml;
  App.createTmcarsFetcher = createTmcarsFetcher;

  App.bridgeManager.register({
    id: "tmcars",
    name: "TMCars",
    defaultUrl: "https://tmcars.info/others/all/kompyuternaya-tehnika/komplektuyuschie-i-zapcasti?city=all&opts.pc_part_gornush=ppg_wideokarta",
    legacyUrls: ["https://tmcars.info/"],
    enabled: true,
    parseHtml: parseTmcarsHtml,
    fetchListings: createTmcarsFetcher({ category: "gpu" }),
    getDemoData
  });
})((window.App = window.App || {}));
