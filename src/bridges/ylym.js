(function (App) {
  "use strict";

  const { extractImageUrl } = App.bridgeManager;

  const GPU_URL = "https://ylym.com.tm/product-categories/wideo-kartalary";
  const CPU_URL = "https://ylym.com.tm/product-categories/prosessor-1";

  const GPU_EXCLUDE_RE = /(?:^|[\s,|(/])(держатель|райзер|riser|ryzer|плата расширения|переходник|кабель|bracket|holder)(?=$|[\s,.)|/])/i;
  const CPU_EXCLUDE_RE = /(?:^|[\s,|(/])(термопаста|термопрокладка|thermal\s*paste|thermal\s*pad|рамка\s+для\s+сокета|contact\s*frame|кулер|cooler)(?=$|[\s,.)|/])/i;

  /**
   * Ylym formats TMT prices like "3.500.0TMT" (dot thousands separator + ".0" decimal).
   */
  function parseYlymPrice(raw) {
    const cleaned = String(raw || "")
      .replace(/del\b/gi, "")
      .replace(/\.\d{1,2}(?=\s*TMT|\s*$)/i, "")
      .replace(/[^\d]/g, "");
    const n = parseInt(cleaned, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  function parseYlymHtml(html, baseUrl, opts = {}) {
    const { excludeRe = null } = opts;
    const doc = new DOMParser().parseFromString(html, "text/html");
    const cards = doc.querySelectorAll(".ps-product");
    const out = [];
    const seen = new Set();

    for (const card of cards) {
      const nameEl = card.querySelector("a.ps-product__title[href], .ps-product__title a[href], .ps-product__title");
      const title = nameEl?.textContent?.replace(/\s+/g, " ").trim();
      if (!title || seen.has(title)) continue;
      if (excludeRe && excludeRe.test(title)) continue;

      const priceBox = card.querySelector(".ps-product__price");
      let priceText = "";
      if (priceBox) {
        const clone = priceBox.cloneNode(true);
        clone.querySelectorAll("del, s").forEach((el) => el.remove());
        priceText = clone.textContent.replace(/\s+/g, " ").trim();
      }
      const price = parseYlymPrice(priceText);
      if (!price) continue;

      seen.add(title);

      const linkEl = card.querySelector("a.ps-product__title[href], .ps-product__thumbnail a[href], a[href*='/products/']");
      let url = linkEl?.getAttribute("href") || baseUrl;
      if (url.startsWith("/")) {
        try { url = new URL(baseUrl).origin + url; } catch { /* keep relative */ }
      }

      const image = extractImageUrl?.(card, baseUrl, ".ps-product__thumbnail img, img") || null;

      out.push({ title, price, currency: "TMT", url, image, source: "ylym" });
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

      for (const item of parseYlymHtml(firstHtml, base, opts)) {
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
        for (const item of parseYlymHtml(html, pageUrl, opts)) {
          if (!seen.has(item.title)) {
            seen.add(item.title);
            out.push(item);
          }
        }
      }

      return out;
    };
  }

  App.parseYlymHtml = parseYlymHtml;
  App.createYlymFetcher = createFetcher;

  // GPU bridge
  App.bridgeManager.register({
    id: "ylym",
    name: "Ylym",
    defaultUrl: GPU_URL,
    enabled: true,
    parseHtml: (html, baseUrl) => parseYlymHtml(html, baseUrl, { excludeRe: GPU_EXCLUDE_RE }),
    fetchListings: createFetcher({ defaultUrl: GPU_URL, excludeRe: GPU_EXCLUDE_RE }),
    getDemoData() {
      return [
        { title: "VGA Zotac Gaming GeForce GTX1650 4GB 128BIT GDDR6", price: 3500, currency: "TMT", url: GPU_URL, source: "ylym" }
      ];
    }
  });

  // CPU bridge
  if (App.cpuBridgeManager) {
    App.cpuBridgeManager.register({
      id: "ylym-cpu",
      name: "Ylym (CPUs)",
      defaultUrl: CPU_URL,
      enabled: true,
      parseHtml: (html, baseUrl) => parseYlymHtml(html, baseUrl, { excludeRe: CPU_EXCLUDE_RE }),
      fetchListings: createFetcher({ defaultUrl: CPU_URL, excludeRe: CPU_EXCLUDE_RE }),
      getDemoData() {
        return [
          { title: "Intel Core i5 6500 3.20 Ghz 1151", price: 920, currency: "TMT", url: CPU_URL, source: "ylym" }
        ];
      }
    });
  }
})((window.App = window.App || {}));
