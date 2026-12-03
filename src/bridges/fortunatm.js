(function (App) {
  "use strict";

  const { parsePrice, extractImageUrl } = App.bridgeManager;

  const GPU_URL = "https://fortunatm.com.tm/products.php?id=98";
  const CPU_URL = "https://fortunatm.com.tm/products.php?id=117";

  const GPU_EXCLUDE_RE = /(?:^|[\s,|(/])(держатель|райзер|riser|плата расширения|переходник|кабель|bracket|holder)(?=$|[\s,.)|/])/i;
  const CPU_EXCLUDE_RE = /(?:^|[\s,|(/])(термопаста|термопрокладка|thermal\s*paste|thermal\s*pad|рамка\s+для\s+сокета|contact\s*frame|кулер|cooler)(?=$|[\s,.)|/])/i;

  function parseFortunaHtml(html, baseUrl, opts = {}) {
    const { excludeRe = null } = opts;
    const doc = new DOMParser().parseFromString(html, "text/html");
    const cards = doc.querySelectorAll(".product-grid .product-card, .product-card");
    const out = [];
    const seen = new Set();

    for (const card of cards) {
      const nameEl = card.querySelector("a.prod-title, .prod-title a, .prod-title");
      const title = nameEl?.textContent?.replace(/\s+/g, " ").trim();
      if (!title || seen.has(title)) continue;
      if (excludeRe && excludeRe.test(title)) continue;

      const priceEl = card.querySelector(".price-box .price, .price");
      const priceText = priceEl ? priceEl.textContent.replace(/[\s\u00a0]+/g, "") : "";
      const price = parsePrice(priceText);
      if (!price) continue;

      seen.add(title);

      const href = nameEl?.getAttribute("href") || card.querySelector("a.prod-img-box")?.getAttribute("href") || baseUrl;
      let url = href;
      try {
        url = new URL(href, baseUrl).href;
      } catch { /* keep raw */ }

      const image = extractImageUrl?.(card, baseUrl, ".prod-img-box img, img") || null;

      out.push({ title, price, currency: "TMT", url, image, source: "fortunatm" });
    }

    return out;
  }

  // GPU bridge
  App.bridgeManager.register({
    id: "fortunatm",
    name: "FortunaTM",
    defaultUrl: GPU_URL,
    enabled: true,
    parseHtml: (html, baseUrl) => parseFortunaHtml(html, baseUrl, { excludeRe: GPU_EXCLUDE_RE }),
    getDemoData() {
      return [
        { title: "Видеокарта WINNFOX GT730 4GB/128BIT/DDR3", price: 740, currency: "TMT", url: GPU_URL, source: "fortunatm" }
      ];
    }
  });

  // CPU bridge
  if (App.cpuBridgeManager) {
    App.cpuBridgeManager.register({
      id: "fortunatm-cpu",
      name: "FortunaTM (CPUs)",
      defaultUrl: CPU_URL,
      enabled: true,
      parseHtml: (html, baseUrl) => parseFortunaHtml(html, baseUrl, { excludeRe: CPU_EXCLUDE_RE }),
      getDemoData() {
        return [
          { title: "Процессор Intel Core i5-12400F Tray", price: 2664, currency: "TMT", url: CPU_URL, source: "fortunatm" }
        ];
      }
    });
  }
})((window.App = window.App || {}));
