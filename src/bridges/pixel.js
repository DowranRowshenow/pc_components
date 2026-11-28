(function (App) {
  "use strict";

  const GPU_EXCLUDE_RE = /(?:^|[\s,|(/])(держатель|райзер|riser|плата расширения|переходник|кабель|bracket|holder)(?=$|[\s,.)|/])/i;

  function getDemoData() {
    return [
      { title: "Видеокарта GeForce RTX 5060 | 8 GB | ASUS Dual OC | Европейский релиз", price: 9800, currency: "TMT", url: "https://pixel.com.tm/index.php?route=product/category&path=114_65&limit=100", source: "pixel" },
      { title: "Видеокарта GeForce RTX 5060 TI | 16 GB | Palit Infinity 3", price: 11800, currency: "TMT", url: "https://pixel.com.tm/index.php?route=product/category&path=114_65&limit=100", source: "pixel" },
      { title: "Видеокарта Radeon RX 6600 XT (аналог RTX 3060) | 8 GB | XFX Black Gaming | Б/У", price: 5900, currency: "TMT", url: "https://pixel.com.tm/index.php?route=product/category&path=114_65&limit=100", source: "pixel" },
      { title: "Видеокарта Radeon RX 570 (аналог GTX 1060) | 8 GB | XFX RS XXX Edition | Б/У", price: 1960, currency: "TMT", url: "https://pixel.com.tm/index.php?route=product/category&path=114_65&limit=100", source: "pixel" },
      { title: "Видеокарта GeForce RTX 3060 | 12 GB | MSI Ventus 2X OC", price: 6900, currency: "TMT", url: "https://pixel.com.tm/index.php?route=product/category&path=114_65&limit=100", source: "pixel" }
    ];
  }

  if (!App.createUniShopParser) return;

  App.bridgeManager.register({
    id: "pixel",
    name: "Pixel",
    defaultUrl: "https://pixel.com.tm/index.php?route=product/category&path=114_65&limit=100",
    legacyUrls: ["https://pixel.com.tm/"],
    enabled: true,
    parseHtml: App.createUniShopParser({ source: "pixel", excludeRe: GPU_EXCLUDE_RE }),
    getDemoData
  });
})((window.App = window.App || {}));
