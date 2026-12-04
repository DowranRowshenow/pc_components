(function (App) {
  "use strict";

  const { parsePrice, extractImageUrl } = App.bridgeManager;

  const GPU_URL = "https://sumbar-computer.com/categories/videokarty-gpu";
  const CPU_URL = "https://sumbar-computer.com/categories/processory-cpu";

  const GPU_EXCLUDE_RE = /(?:^|[\s,|(/])(держатель|райзер|riser|плата расширения|переходник|кабель|bracket|holder)(?=$|[\s,.)|/])/i;
  const CPU_EXCLUDE_RE = /(?:^|[\s,|(/])(термопаста|термопрокладка|thermal\s*paste|thermal\s*pad|рамка\s+для\s+сокета|contact\s*frame|кулер|cooler)(?=$|[\s,.)|/])/i;

  function parseSumbarHtml(html, baseUrl, opts = {}) {
    const { excludeRe = null } = opts;
    const doc = new DOMParser().parseFromString(html, "text/html");
    const cards = doc.querySelectorAll(".product");
    const out = [];
    const seen = new Set();

    for (const card of cards) {
      const links = Array.from(card.querySelectorAll("a[href*='/product/']"));
      const nameEl = links.find((a) => a.textContent.trim().length > 0) || links[0];
      const title = nameEl?.textContent?.replace(/\s+/g, " ").trim();
      if (!title || seen.has(title)) continue;
      if (excludeRe && excludeRe.test(title)) continue;

      const clone = card.cloneNode(true);
      clone.querySelectorAll("a[href*='/product/'], .d-none, del, s").forEach((el) => el.remove());
      const bodyText = clone.textContent.replace(/\s+/g, " ").trim();
      const priceMatch = bodyText.match(/(\d[\d\s\u00a0]*(?:\.\d{1,2})?)\s*TMT/i);
      const price = priceMatch ? parsePrice(priceMatch[1].replace(/[\s\u00a0]+/g, "")) : null;
      if (!price) continue;

      seen.add(title);

      let url = nameEl?.getAttribute("href") || baseUrl;
      try {
        url = new URL(url, baseUrl).href;
      } catch { /* keep raw */ }

      const image = extractImageUrl?.(card, baseUrl) || null;

      out.push({ title, price, currency: "TMT", url, image, source: "sumbar" });
    }

    return out;
  }

  App.parseSumbarHtml = parseSumbarHtml;

  // GPU bridge
  App.bridgeManager.register({
    id: "sumbar",
    name: "Sumbar Computer",
    defaultUrl: GPU_URL,
    legacyUrls: ["https://sumbar-computer.com/"],
    enabled: true,
    parseHtml: (html, baseUrl) => parseSumbarHtml(html, baseUrl, { excludeRe: GPU_EXCLUDE_RE }),
    getDemoData() {
      return [
        { title: "Gigabyte GeForce RTX 4070 Windforce OC 12G", price: 11200, currency: "TMT", url: GPU_URL, source: "sumbar" }
      ];
    }
  });

  // CPU bridge
  if (App.cpuBridgeManager) {
    App.cpuBridgeManager.register({
      id: "sumbar-cpu",
      name: "Sumbar Computer (CPUs)",
      defaultUrl: CPU_URL,
      legacyUrls: ["https://sumbar-computer.com/"],
      enabled: true,
      parseHtml: (html, baseUrl) => parseSumbarHtml(html, baseUrl, { excludeRe: CPU_EXCLUDE_RE }),
      getDemoData() {
        return [
          { title: "Intel Core Ultra 7 265K LGA1851 BOX", price: 7800, currency: "TMT", url: CPU_URL, source: "sumbar" }
        ];
      }
    });
  }
})((window.App = window.App || {}));
