(function (App) {
  "use strict";

  const { parsePrice, extractImageUrl } = App.bridgeManager;

  const GPU_URL = "https://nazarly-store.com.tm/ru/catalog/components/graphics-cards";
  const CPU_URL = "https://nazarly-store.com.tm/ru/catalog/components/processors";

  const GPU_EXCLUDE_RE = /(?:^|[\s,|(/])(держатель|райзер|riser|плата расширения|переходник|кабель|bracket|holder)(?=$|[\s,.)|/])/i;
  const CPU_EXCLUDE_RE = /(?:^|[\s,|(/])(термопаста|термопрокладка|thermal\s*paste|thermal\s*pad|рамка\s+для\s+сокета|contact\s*frame)(?=$|[\s,.)|/])/i;

  function parseNazarlyHtml(html, baseUrl, opts = {}) {
    const { excludeRe = null } = opts;
    const doc = new DOMParser().parseFromString(html, "text/html");
    const cards = doc.querySelectorAll(".product-card");
    const out = [];
    const seen = new Set();

    for (const card of cards) {
      const links = Array.from(card.querySelectorAll('a[href*="/product/"]'));
      const nameEl = links.find((a) => a.textContent.trim().length > 0) || links[0];
      const title = nameEl?.textContent?.replace(/\s+/g, " ").trim();
      if (!title || seen.has(title)) continue;
      if (excludeRe && excludeRe.test(title)) continue;

      // Remove title text before scanning price so numbers in model names (e.g. RTX 5060) aren't matched
      const clone = card.cloneNode(true);
      clone.querySelectorAll('a[href*="/product/"]').forEach((a) => a.remove());
      const bodyText = clone.textContent.replace(/\s+/g, " ").trim();
      const priceMatch = bodyText.match(/(\d[\d\s\u00a0]*)\s*TMT/i);
      const price = priceMatch ? parsePrice(priceMatch[1].replace(/[\s\u00a0]+/g, "")) : null;
      if (!price) continue;

      seen.add(title);

      let url = nameEl?.getAttribute("href") || baseUrl;
      if (url.startsWith("/")) {
        try { url = new URL(baseUrl).origin + url; } catch { /* keep relative */ }
      }

      const image = extractImageUrl?.(card, baseUrl) || null;

      out.push({ title, price, currency: "TMT", url, image, source: "nazarly" });
    }

    return out;
  }

  function createNazarlyFetcher(opts = {}) {
    return async function fetchListings(proxyBase, targetUrl) {
      const base = targetUrl || opts.defaultUrl;
      const out = [];
      const seen = new Set();

      const firstReq = proxyBase ? `${proxyBase}${encodeURIComponent(base)}` : base;
      const firstRes = await fetch(firstReq, { signal: AbortSignal.timeout(22000) });
      if (!firstRes.ok) throw new Error(`HTTP ${firstRes.status}`);
      const firstHtml = await firstRes.text();

      for (const item of parseNazarlyHtml(firstHtml, base, opts)) {
        if (!seen.has(item.title)) {
          seen.add(item.title);
          out.push(item);
        }
      }

      const pageNums = [...firstHtml.matchAll(/[?&]page=(\d+)/g)].map((m) => Number(m[1]));
      const maxPage = pageNums.length ? Math.min(5, Math.max(1, ...pageNums)) : 1;

      for (let pg = 2; pg <= maxPage; pg++) {
        const pageUrl = `${base}${base.includes("?") ? "&" : "?"}page=${pg}`;
        const reqUrl = proxyBase ? `${proxyBase}${encodeURIComponent(pageUrl)}` : pageUrl;
        const res = await fetch(reqUrl, { signal: AbortSignal.timeout(22000) });
        if (!res.ok) break;
        const html = await res.text();
        for (const item of parseNazarlyHtml(html, pageUrl, opts)) {
          if (!seen.has(item.title)) {
            seen.add(item.title);
            out.push(item);
          }
        }
      }

      return out;
    };
  }

  App.parseNazarlyHtml = parseNazarlyHtml;
  App.createNazarlyFetcher = createNazarlyFetcher;

  // GPU bridge
  App.bridgeManager.register({
    id: "nazarly",
    name: "Nazarly Store",
    defaultUrl: GPU_URL,
    enabled: true,
    parseHtml: (html, baseUrl) => parseNazarlyHtml(html, baseUrl, { excludeRe: GPU_EXCLUDE_RE }),
    fetchListings: createNazarlyFetcher({ defaultUrl: GPU_URL, excludeRe: GPU_EXCLUDE_RE }),
    getDemoData() {
      return [
        { title: "Видеокарта ASUS DUAL OC RTX5060 8GB GDDR7", price: 12900, currency: "TMT", url: GPU_URL, source: "nazarly" }
      ];
    }
  });

  // CPU bridge
  if (App.cpuBridgeManager) {
    App.cpuBridgeManager.register({
      id: "nazarly-cpu",
      name: "Nazarly Store (CPUs)",
      defaultUrl: CPU_URL,
      enabled: true,
      parseHtml: (html, baseUrl) => parseNazarlyHtml(html, baseUrl, { excludeRe: CPU_EXCLUDE_RE }),
      fetchListings: createNazarlyFetcher({ defaultUrl: CPU_URL, excludeRe: CPU_EXCLUDE_RE }),
      getDemoData() {
        return [
          { title: "Процессор AMD Ryzen 7 7800X3D OEM", price: 5299, currency: "TMT", url: CPU_URL, source: "nazarly" }
        ];
      }
    });
  }
})((window.App = window.App || {}));
