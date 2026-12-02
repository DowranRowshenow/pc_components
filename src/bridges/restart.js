(function (App) {
  "use strict";

  const { parsePrice, extractImageUrl } = App.bridgeManager;

  /**
   * Parse Restart Computer (restart.com.tm) OpenCart FrameTheme category HTML.
   * Cards live inside .products-container .product-item, with out-of-stock items priced at 0TMT.
   */
  function parseRestartHtml(html, baseUrl, opts = {}) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const { excludeRe = null } = opts;

    let cards = doc.querySelectorAll(".products-container .product-item");
    if (!cards.length) {
      cards = doc.querySelectorAll(".product-item");
    }

    const out = [];
    const seen = new Set();

    for (const card of cards) {
      const nameEl = card.querySelector(".product-name a[href]") || card.querySelector(".product-name a");
      const title = nameEl?.textContent?.replace(/\s+/g, " ").trim();
      if (!title || seen.has(title)) continue;
      if (excludeRe && excludeRe.test(title)) continue;

      const priceBox = card.querySelector(".price");
      let priceText = "";
      if (priceBox) {
        const clone = priceBox.cloneNode(true);
        clone.querySelectorAll("s, del, .price-old").forEach((el) => el.remove());
        priceText = clone.querySelector(".h6, .text-danger")?.textContent || clone.textContent;
      }
      const price = parsePrice(priceText);
      if (!price) continue;

      seen.add(title);

      let url = nameEl?.getAttribute("href") || baseUrl;
      if (url.startsWith("/")) {
        try { url = new URL(baseUrl).origin + url; } catch { /* keep relative */ }
      }

      const image = extractImageUrl?.(card, baseUrl, ".product-image img, img") || null;

      out.push({ title, price, currency: "TMT", url, image, source: "restart" });
    }

    return out;
  }

  function createRestartHtmlParser(opts = {}) {
    return (html, baseUrl) => parseRestartHtml(html, baseUrl, opts);
  }

  function getDemoData() {
    return [
      { title: "Видеокарта ASUS Dual GeForce RTX 5060 OC Edition 8GB", price: 10400, currency: "TMT", url: "https://restart.com.tm/vidiokarty?limit=100", source: "restart" },
      { title: "Видеокарта ASUS Prime GeForce RTX 5060 Ti OC Edition 8GB", price: 10900, currency: "TMT", url: "https://restart.com.tm/vidiokarty?limit=100", source: "restart" },
      { title: "Видеокарта Sapphire AMD Radeon RX 9060 XT 16GB GDDR6", price: 10900, currency: "TMT", url: "https://restart.com.tm/vidiokarty?limit=100", source: "restart" },
      { title: "Видеокарта NVIDIA GeForce RTX 4060 Ti PNY 8GB GDDR6", price: 9610, currency: "TMT", url: "https://restart.com.tm/vidiokarty?limit=100", source: "restart" },
      { title: "Видеокарта NVIDIA GeForce RTX 2070 Gigabyte 8GB GDDR6 (Б/У)", price: 3900, currency: "TMT", url: "https://restart.com.tm/vidiokarty?limit=100", source: "restart" },
      { title: "Видеокарта Sapphire AMD Radeon RX 570 4GB GDDR5 (Used)", price: 1200, currency: "TMT", url: "https://restart.com.tm/vidiokarty?limit=100", source: "restart" }
    ];
  }

  App.parseRestartHtml = parseRestartHtml;
  App.createRestartHtmlParser = createRestartHtmlParser;

  App.bridgeManager.register({
    id: "restart",
    name: "Restart Computer",
    defaultUrl: "https://restart.com.tm/vidiokarty?limit=100",
    legacyUrls: ["https://restart.com.tm/", "https://restart.com.tm/videokarty"],
    enabled: true,
    parseHtml: createRestartHtmlParser({
      excludeRe: /(?:^|[\s,(/])(держатель|райзер|riser|плата расширения|переходник|кабель|bracket|holder)(?=$|[\s,.)/])/i
    }),
    getDemoData
  });
})((window.App = window.App || {}));
