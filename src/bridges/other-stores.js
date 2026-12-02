(function (App) {
  "use strict";

  const { parsePrice, register, extractImageUrl } = App.bridgeManager;

  function createGenericHtmlParser(sourceId) {
    return function parseHtml(html, baseUrl) {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const selectors = [
        ".product-thumb",
        ".product-card",
        ".product-item",
        ".catalog-item",
        ".item-card",
        "article.product",
        "[class*='product-card']"
      ];

      let cards = [];
      for (const sel of selectors) {
        const found = Array.from(doc.querySelectorAll(sel));
        if (found.length >= 2) {
          cards = found;
          break;
        }
      }

      const out = [];
      const seen = new Set();

      for (const card of cards) {
        const titleEl = card.querySelector(".product-thumb__name, .product-title, .title, .name, h2, h3, h4") || card.querySelector("a[href]");
        const priceEl = card.querySelector(".price-new, .product-price, .price, [class*='price']");
        const linkEl = card.querySelector("a[href]");

        const title = titleEl?.textContent?.trim();
        const price = parsePrice(priceEl?.textContent);
        if (!title || !price || seen.has(title)) continue;
        seen.add(title);

        let url = linkEl?.getAttribute("href") || baseUrl;
        if (url.startsWith("/")) {
          try {
            url = new URL(baseUrl).origin + url;
          } catch {
            // Keep relative
          }
        }

        const image = extractImageUrl?.(card, baseUrl) || null;

        out.push({ title, price, currency: "TMT", url, image, source: sourceId });
      }

      return out;
    };
  }

  const STORES = [
    {
      id: "nts",
      name: "NTS",
      defaultUrl: "https://nts.com.tm/",
      enabled: false,
      demo: [
        { title: "EVGA GeForce RTX 2060 Super XC Ultra 8GB", price: 4700, currency: "TMT", url: "https://nts.com.tm/", source: "nts" }
      ]
    },
    {
      id: "akyol",
      name: "Akyol",
      defaultUrl: "https://akyol.com.tm/",
      enabled: false,
      demo: []
    },
    {
      id: "sumbar",
      name: "Sumbar Computer",
      defaultUrl: "https://sumbar-computer.com/",
      enabled: false,
      demo: [
        { title: "Gigabyte GeForce RTX 4070 Windforce OC 12G", price: 11200, currency: "TMT", url: "https://sumbar-computer.com/", source: "sumbar" }
      ]
    }
  ];

  App.createGenericHtmlParser = createGenericHtmlParser;

  for (const s of STORES) {
    register({
      id: s.id,
      name: s.name,
      defaultUrl: s.defaultUrl,
      enabled: s.enabled,
      parseHtml: createGenericHtmlParser(s.id),
      getDemoData: () => s.demo
    });
  }
})((window.App = window.App || {}));
