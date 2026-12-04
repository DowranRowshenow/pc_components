(function (App) {
  "use strict";

  const { parsePrice, extractImageUrl } = App.bridgeManager;

  const GPU_URL = "https://akyol.com.tm/category/1/PC_Components/Graphics_cards/";
  const CPU_URL = "https://akyol.com.tm/category/1/PC_Components/Processors/";

  const GPU_EXCLUDE_RE = /(?:^|[\s,|(/])(держатель|райзер|riser|плата расширения|переходник|кабель|bracket|holder)(?=$|[\s,.)|/])/i;
  const CPU_EXCLUDE_RE = /(?:^|[\s,|(/])(термопаста|термопрокладка|thermal\s*paste|thermal\s*pad|рамка\s+для\s+сокета|contact\s*frame|кулер|cooler)(?=$|[\s,.)|/])/i;

  function parseAkyolHtml(html, baseUrl, opts = {}) {
    const { excludeRe = null } = opts;
    const doc = new DOMParser().parseFromString(html, "text/html");
    const cards = doc.querySelectorAll(".product-tile");
    const out = [];
    const seen = new Set();

    for (const card of cards) {
      const nameEl = card.querySelector(".product-tile__name a, .product-tile__title a, [itemprop='name']");
      const title = nameEl?.textContent?.replace(/\s+/g, " ").trim();
      if (!title || seen.has(title)) continue;
      if (excludeRe && excludeRe.test(title)) continue;

      const priceBox = card.querySelector(".product-tile__price, .price");
      let priceText = "";
      if (priceBox) {
        const clone = priceBox.cloneNode(true);
        clone.querySelectorAll(".product-tile__old-price, .compare-at-price, del, s").forEach((el) => el.remove());
        priceText = clone.textContent.replace(/[\s\u00a0]+/g, "");
      }
      const price = parsePrice(priceText);
      if (!price) continue;

      seen.add(title);

      const href = nameEl?.getAttribute("href") || card.querySelector(".product-tile__image a")?.getAttribute("href") || baseUrl;
      let url = href;
      try {
        url = new URL(href, baseUrl).href;
      } catch { /* keep raw */ }

      const image = extractImageUrl?.(card, baseUrl, ".product-tile__image img, img") || null;
      const images = [];
      const seenImgs = new Set();
      if (image) { seenImgs.add(image); images.push(image); }
      for (const item of card.querySelectorAll(".tile-gallery__item[data-img]")) {
        const rel = item.getAttribute("data-img");
        if (!rel) continue;
        try {
          const abs = new URL(rel, baseUrl).href;
          if (!seenImgs.has(abs)) { seenImgs.add(abs); images.push(abs); }
        } catch { /* ignore */ }
      }

      out.push({ title, price, currency: "TMT", url, image, images, source: "akyol" });
    }

    return out;
  }

  function createFetcher(opts = {}) {
    return async function fetchListings(proxyBase, targetUrl) {
      const base = targetUrl || opts.defaultUrl;
      const out = [];
      const seen = new Set();

      const firstReq = proxyBase ? `${proxyBase}${encodeURIComponent(base)}` : base;
      const firstRes = await fetch(firstReq, { signal: AbortSignal.timeout(22000) });
      if (!firstRes.ok) throw new Error(`HTTP ${firstRes.status}`);
      const firstHtml = await firstRes.text();

      for (const item of parseAkyolHtml(firstHtml, base, opts)) {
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
        for (const item of parseAkyolHtml(html, pageUrl, opts)) {
          if (!seen.has(item.title)) {
            seen.add(item.title);
            out.push(item);
          }
        }
      }

      return out;
    };
  }

  App.parseAkyolHtml = parseAkyolHtml;
  App.createAkyolFetcher = createFetcher;

  // GPU bridge
  App.bridgeManager.register({
    id: "akyol",
    name: "Akyol",
    defaultUrl: GPU_URL,
    legacyUrls: ["https://akyol.com.tm/"],
    enabled: true,
    parseHtml: (html, baseUrl) => parseAkyolHtml(html, baseUrl, { excludeRe: GPU_EXCLUDE_RE }),
    fetchListings: createFetcher({ defaultUrl: GPU_URL, excludeRe: GPU_EXCLUDE_RE }),
    getDemoData() {
      return [
        { title: "Видеокарта GIGABYTE GeForce RTX 5060 WINDFORCE OC 8GB GDDR7", price: 11371, currency: "TMT", url: GPU_URL, source: "akyol" }
      ];
    }
  });

  // CPU bridge
  if (App.cpuBridgeManager) {
    App.cpuBridgeManager.register({
      id: "akyol-cpu",
      name: "Akyol (CPUs)",
      defaultUrl: CPU_URL,
      legacyUrls: ["https://akyol.com.tm/"],
      enabled: true,
      parseHtml: (html, baseUrl) => parseAkyolHtml(html, baseUrl, { excludeRe: CPU_EXCLUDE_RE }),
      fetchListings: createFetcher({ defaultUrl: CPU_URL, excludeRe: CPU_EXCLUDE_RE }),
      getDemoData() {
        return [];
      }
    });
  }
})((window.App = window.App || {}));
