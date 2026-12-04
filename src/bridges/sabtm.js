(function (App) {
  "use strict";

  const { parsePrice, extractImageUrl } = App.bridgeManager;

  const GPU_URL = "https://sabtm.com.tm/product-category/komplektujushhie-dlja-pk/video-karty/";
  const CPU_URL = "https://sabtm.com.tm/product-category/komplektujushhie-dlja-pk/processory/";

  const GPU_EXCLUDE_RE = /(?:^|[\s,|(/])(держатель|райзер|riser|плата расширения|переходник|кабель|bracket|holder)(?=$|[\s,.)|/])/i;
  const CPU_EXCLUDE_RE = /(?:^|[\s,|(/])(термопаста|термопрокладка|thermal\s*paste|thermal\s*pad|рамка\s+для\s+сокета|contact\s*frame|кулер|cooler)(?=$|[\s,.)|/])/i;

  function recoverTruncatedTitle(title, url) {
    if (!/[…]$|\.\.\.$/.test(title) || !url) return title;
    try {
      const slug = new URL(url).pathname.split("/").filter(Boolean).pop() || "";
      if (slug) {
        const readable = decodeURIComponent(slug).replace(/[-_]+/g, " ").trim();
        if (readable.length > title.length) return readable;
      }
    } catch { /* ignore */ }
    return title;
  }

  function parseSabtmHtml(html, baseUrl, opts = {}) {
    const { excludeRe = null } = opts;
    const doc = new DOMParser().parseFromString(html, "text/html");
    const cards = doc.querySelectorAll("ul.products li.product, .products .product");
    const out = [];
    const seen = new Set();

    for (const card of cards) {
      const linkEl = card.querySelector("a.woocommerce-LoopProduct-link[href], a[href*='/product/']");
      const titleEl = card.querySelector(".woocommerce-loop-product__title, h2, h3") || linkEl;
      let url = linkEl?.getAttribute("href") || baseUrl;
      if (url.startsWith("/")) {
        try { url = new URL(baseUrl).origin + url; } catch { /* keep relative */ }
      }

      const rawTitle = titleEl?.textContent?.replace(/\s+/g, " ").trim();
      if (!rawTitle) continue;
      const title = recoverTruncatedTitle(rawTitle, url);
      if (seen.has(title)) continue;
      if (excludeRe && excludeRe.test(title)) continue;

      const priceBox = card.querySelector(".product__price-bottom, .product__price, .price");
      let priceText = "";
      if (priceBox) {
        const clone = priceBox.cloneNode(true);
        clone.querySelectorAll("del, s").forEach((el) => el.remove());
        priceText = (clone.querySelector("ins .amount, .amount")?.textContent || clone.textContent)
          .replace(/[\s\u00a0]+/g, "");
      }
      const price = parsePrice(priceText);
      if (!price) continue;

      seen.add(title);
      const image = extractImageUrl?.(card, baseUrl) || null;

      out.push({ title, price, currency: "TMT", url, image, source: "sabtm" });
    }

    return out;
  }

  function buildPageUrl(base, pg) {
    const clean = base.replace(/\/page\/\d+\/?/, "/").replace(/\/+$/, "") + "/";
    return pg <= 1 ? clean : `${clean}page/${pg}/`;
  }

  function createFetcher(opts = {}) {
    return async function fetchListings(proxyBase, targetUrl) {
      const base = targetUrl || opts.defaultUrl;
      const out = [];
      const seen = new Set();

      const firstUrl = buildPageUrl(base, 1);
      const firstReq = proxyBase ? `${proxyBase}${encodeURIComponent(firstUrl)}` : firstUrl;
      const firstRes = await fetch(firstReq, { signal: AbortSignal.timeout(22000) });
      if (!firstRes.ok) throw new Error(`HTTP ${firstRes.status}`);
      const firstHtml = await firstRes.text();

      for (const item of parseSabtmHtml(firstHtml, firstUrl, opts)) {
        if (!seen.has(item.title)) {
          seen.add(item.title);
          out.push(item);
        }
      }

      const pageNums = [...firstHtml.matchAll(/\/page\/(\d+)\//g)].map((m) => Number(m[1]));
      const maxPage = pageNums.length ? Math.min(8, Math.max(1, ...pageNums)) : 1;

      for (let pg = 2; pg <= maxPage; pg++) {
        const pageUrl = buildPageUrl(base, pg);
        const reqUrl = proxyBase ? `${proxyBase}${encodeURIComponent(pageUrl)}` : pageUrl;
        const res = await fetch(reqUrl, { signal: AbortSignal.timeout(22000) });
        if (!res.ok) break;
        const html = await res.text();
        for (const item of parseSabtmHtml(html, pageUrl, opts)) {
          if (!seen.has(item.title)) {
            seen.add(item.title);
            out.push(item);
          }
        }
      }

      return out;
    };
  }

  App.parseSabtmHtml = parseSabtmHtml;
  App.createSabtmFetcher = createFetcher;

  // GPU bridge
  App.bridgeManager.register({
    id: "sabtm",
    name: "SAB.tm",
    defaultUrl: GPU_URL,
    enabled: true,
    parseHtml: (html, baseUrl) => parseSabtmHtml(html, baseUrl, { excludeRe: GPU_EXCLUDE_RE }),
    fetchListings: createFetcher({ defaultUrl: GPU_URL, excludeRe: GPU_EXCLUDE_RE }),
    getDemoData() {
      return [
        { title: "Видеокарта Sapphire Pulse Gaming AMD RADEON RX9070XT 16GB", price: 18500, currency: "TMT", url: GPU_URL, source: "sabtm" }
      ];
    }
  });

  // CPU bridge
  if (App.cpuBridgeManager) {
    App.cpuBridgeManager.register({
      id: "sabtm-cpu",
      name: "SAB.tm (CPUs)",
      defaultUrl: CPU_URL,
      enabled: true,
      parseHtml: (html, baseUrl) => parseSabtmHtml(html, baseUrl, { excludeRe: CPU_EXCLUDE_RE }),
      fetchListings: createFetcher({ defaultUrl: CPU_URL, excludeRe: CPU_EXCLUDE_RE }),
      getDemoData() {
        return [
          { title: "Processor INTEL Core i5-11400 2.60Ghz 12Mb LGA 1200 OEM", price: 2100, currency: "TMT", url: CPU_URL, source: "sabtm" }
        ];
      }
    });
  }
})((window.App = window.App || {}));
