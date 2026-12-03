(function (App) {
  "use strict";

  const { parsePrice, extractImageUrl } = App.bridgeManager;

  const GPU_EXCLUDE_RE = /(?:^|[\s,|(/])(держатель|райзер|riser|плата расширения|переходник|кабель|bracket|holder)(?=$|[\s,.)|/])/i;
  const CPU_EXCLUDE_RE = /(?:^|[\s,|(/])(термопаста|термопрокладка|thermal\s*paste|thermal\s*pad|рамка\s+для\s+сокета|contact\s*frame)(?=$|[\s,.)|/])/i;

  /**
   * Parse NTS Computers (nts-computers.com) OpenCart Revolution HTML.
   * Strips .price-old so discounted .price-new TMT prices are used instead of old prices.
   */
  function parseNtsHtml(html, baseUrl, opts = {}) {
    const { excludeRe = null } = opts;
    const doc = new DOMParser().parseFromString(html, "text/html");
    const cards = doc.querySelectorAll(".product-thumb");
    const out = [];
    const seen = new Set();

    for (const card of cards) {
      const nameEl =
        card.querySelector(".caption h4 a[href]") ||
        card.querySelector(".product-name a[href]") ||
        card.querySelector(".caption a[href]");
      const title = nameEl?.textContent?.replace(/\s+/g, " ").trim();
      if (!title || seen.has(title)) continue;
      if (excludeRe && excludeRe.test(title)) continue;

      const priceBox = card.querySelector(".price");
      let priceText = "";
      if (priceBox) {
        const clone = priceBox.cloneNode(true);
        clone.querySelectorAll(".price-old, s, del, meta").forEach((el) => el.remove());
        priceText = clone.querySelector(".price-new")?.textContent || clone.textContent;
      }
      const price = parsePrice(priceText);
      if (!price) continue;

      seen.add(title);

      let url = nameEl?.getAttribute("href") || baseUrl;
      if (url.startsWith("/")) {
        try { url = new URL(baseUrl).origin + url; } catch { /* keep relative */ }
      }

      const image = extractImageUrl?.(card, baseUrl, ".image img, img") || null;

      out.push({ title, price, currency: "TMT", url, image, source: "nts" });
    }

    return out;
  }

  App.parseNtsHtml = parseNtsHtml;

  // GPU bridge
  App.bridgeManager.register({
    id: "nts",
    name: "NTS Computers",
    defaultUrl: "https://www.nts-computers.com/hardware/vga/",
    legacyUrls: ["https://nts.com.tm/", "https://www.nts-computers.com/"],
    enabled: true,
    parseHtml: (html, baseUrl) => parseNtsHtml(html, baseUrl, { excludeRe: GPU_EXCLUDE_RE }),
    getDemoData() {
      return [
        { title: "EVGA GeForce RTX 2060 Super XC Ultra 8GB", price: 4700, currency: "TMT", url: "https://www.nts-computers.com/hardware/vga/", source: "nts" }
      ];
    }
  });

  // CPU bridge
  if (App.cpuBridgeManager) {
    App.cpuBridgeManager.register({
      id: "nts-cpu",
      name: "NTS Computers (CPUs)",
      defaultUrl: "https://www.nts-computers.com/hardware/cpu/",
      legacyUrls: ["https://nts.com.tm/", "https://www.nts-computers.com/"],
      enabled: true,
      parseHtml: (html, baseUrl) => parseNtsHtml(html, baseUrl, { excludeRe: CPU_EXCLUDE_RE }),
      getDemoData() {
        return [];
      }
    });
  }
})((window.App = window.App || {}));
