(function (App) {
  "use strict";

  const { parsePrice, extractImageUrl } = App.bridgeManager;

  // Real OpenCart UniShop2 HTML structure (Ezber, Pixel, etc.):
  // - name: <a class="product-thumb__name" href="...">
  // - price: <div class="product-thumb__price price" data-price="3700" data-special="0">
  //   → data-special > 0 means discounted; data-price is regular price
  function parseUniShopHtml(html, baseUrl, opts = {}) {
    const { source = "ezber", excludeRe = null } = opts;
    const doc = new DOMParser().parseFromString(html, "text/html");

    // IMPORTANT: scope strictly to .products-block > .product-layout > .product-thumb
    // This skips the "Recommended / Bestseller" carousel (.uni-item) that OpenCart UniShop2
    // injects at the top of every category page and contains unrelated products.
    let cards = doc.querySelectorAll(".products-block .product-layout .product-thumb");
    if (!cards.length) {
      // Fallback: any product-layout > product-thumb (still excludes uni-item)
      cards = doc.querySelectorAll(".product-layout .product-thumb");
    }
    const out = [];
    const seen = new Set();

    for (const card of cards) {
      const nameEl = card.querySelector("a.product-thumb__name");
      const priceEl = card.querySelector(".product-thumb__price[data-price]");

      const title = nameEl?.textContent?.replace(/\s+/g, " ").trim();
      if (!title || seen.has(title)) continue;
      if (excludeRe && excludeRe.test(title)) continue;

      // data-special > 0 → discounted price; else use data-price (regular price)
      const special = parseFloat(priceEl?.getAttribute("data-special") || "0");
      const regular = parseFloat(priceEl?.getAttribute("data-price") || "0");
      const price = (special > 0 ? special : regular) || parsePrice(priceEl?.textContent);

      if (!price) continue;
      seen.add(title);

      let url = nameEl?.getAttribute("href") || baseUrl;
      if (url.startsWith("/")) {
        try { url = new URL(baseUrl).origin + url; } catch { /* keep relative */ }
      }

      const image = extractImageUrl?.(card, baseUrl, ".product-thumb__image img, img") || null;

      out.push({ title, price, currency: "TMT", url, image, source });
    }

    return out;
  }

  function createUniShopParser(opts = {}) {
    return (html, baseUrl) => parseUniShopHtml(html, baseUrl, opts);
  }

  const parseHtml = createUniShopParser({ source: "ezber" });

  function getDemoData() {
    return [
      { title: "Видеокарта NVIDIA RTX5070ti 16GB GDDR7 Zotac Solid SFF OC 3xFAN", price: 34000, currency: "TMT", url: "https://ezber.com.tm/videokarty?product_id=3587", source: "ezber" },
      { title: "Видеокарта AMD Sapphire PULSE RX5700XT 8 ГБ Б/У", price: 3500, currency: "TMT", url: "https://ezber.com.tm/videokarty?product_id=4593", source: "ezber" },
      { title: "ВИДЕОКАРТА NVIDIA GTX1660s Galax 6GB GDDR6", price: 3700, currency: "TMT", url: "https://ezber.com.tm/videokarty?product_id=3216", source: "ezber" },
      { title: "Видеокарта NVIDIA GTX1050ti Galax 4GB DDR5", price: 1200, currency: "TMT", url: "https://ezber.com.tm/videokarty", source: "ezber" },
      { title: "Видеокарта AMD RX570 Sapphire 8GB Black Б/У", price: 1800, currency: "TMT", url: "https://ezber.com.tm/videokarty", source: "ezber" },
      { title: "Видеокарта NVIDIA RTX3080 10GB GDDR6X Asus Tuf Gaming Б/У", price: 7500, currency: "TMT", url: "https://ezber.com.tm/videokarty", source: "ezber" },
      { title: "Видеокарта NVIDIA RTX3070ti 8GB GDDR6X PNY 3xFAN Б/У", price: 6800, currency: "TMT", url: "https://ezber.com.tm/videokarty", source: "ezber" },
      { title: "Видеокарта NVIDIA RTX2060s 8GB GDDR6 Galax", price: 4200, currency: "TMT", url: "https://ezber.com.tm/videokarty", source: "ezber" }
    ];
  }

  App.parseUniShopHtml = parseUniShopHtml;
  App.createUniShopParser = createUniShopParser;
  App.parseEzberHtml = parseHtml;

  App.bridgeManager.register({
    id: "ezber",
    name: "Ezber",
    defaultUrl: "https://ezber.com.tm/videokarty",
    enabled: true,
    parseHtml,
    getDemoData
  });
})((window.App = window.App || {}));
