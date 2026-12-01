(function (App) {
  "use strict";

  const cpuBridge = App.cpuBridgeManager;
  if (!cpuBridge) return;

  // Reuse Ezber OpenCart HTML parser
  App.bridgeManager && cpuBridge.register({
    id: "ezber-cpu",
    name: "Ezber (CPUs)",
    defaultUrl: "https://ezber.com.tm/index.php?route=product/category&path=118&limit=100",
    legacyUrls: ["https://ezber.com.tm/protsessory"],
    enabled: true,
    parseHtml: App.parseEzberHtml,
    getDemoData() {
      return [
        { title: "Процессор AMD Ryzen 7 7800X3D AM5 OEM", price: 6900, currency: "TMT", url: "https://ezber.com.tm/index.php?route=product/category&path=118", source: "ezber" },
        { title: "Процессор Intel Core i5-14600KF LGA1700 TRAY", price: 4300, currency: "TMT", url: "https://ezber.com.tm/index.php?route=product/category&path=118", source: "ezber" },
        { title: "Процессор Intel Core i5-12400F LGA1700 TRAY", price: 1850, currency: "TMT", url: "https://ezber.com.tm/index.php?route=product/category&path=118", source: "ezber" },
        { title: "Процессор AMD Ryzen 5 5600X AM4 TRAY", price: 2150, currency: "TMT", url: "https://ezber.com.tm/index.php?route=product/category&path=118", source: "ezber" },
        { title: "Процессор Intel Core i7-14700K LGA1700 BOX", price: 7400, currency: "TMT", url: "https://ezber.com.tm/index.php?route=product/category&path=118", source: "ezber" },
        { title: "Процессор AMD Ryzen 5 7500F AM5 OEM", price: 2950, currency: "TMT", url: "https://ezber.com.tm/index.php?route=product/category&path=118", source: "ezber" },
        { title: "Процессор Intel Core i9-14900K LGA1700 BOX", price: 10200, currency: "TMT", url: "https://ezber.com.tm/index.php?route=product/category&path=118", source: "ezber" },
        { title: "Процессор AMD Ryzen 7 5700X3D AM4 TRAY", price: 3800, currency: "TMT", url: "https://ezber.com.tm/index.php?route=product/category&path=118", source: "ezber" }
      ];
    }
  });

  if (App.parseRestartHtml) {
    cpuBridge.register({
      id: "restart-cpu",
      name: "Restart Computer (CPUs)",
      defaultUrl: "https://restart.com.tm/electronics?limit=100",
      legacyUrls: ["https://restart.com.tm/", "https://restart.com.tm/electronics"],
      enabled: true,
      parseHtml: (html, baseUrl) => App.parseRestartHtml(html, baseUrl),
      getDemoData() {
        return [
          { title: "Процессор Intel Core i5-14400F LGA1700", price: 2900, currency: "TMT", url: "https://restart.com.tm/electronics?limit=100", source: "restart" },
          { title: "Процессор Intel Core i5-12400F LGA1700", price: 2500, currency: "TMT", url: "https://restart.com.tm/electronics?limit=100", source: "restart" },
          { title: "Процессор Intel Core Ultra 7 265F LGA1851", price: 6900, currency: "TMT", url: "https://restart.com.tm/electronics?limit=100", source: "restart" },
          { title: "Процессор Intel Core i7-13700F LGA 1700", price: 6100, currency: "TMT", url: "https://restart.com.tm/electronics?limit=100", source: "restart" }
        ];
      }
    });
  }

  const PIXEL_CPU_EXCLUDE_RE = /(?:^|[\s,|(/])(рамка\s+для\s+сокета|термопаста|thermal\s*paste|contact\s*frame)(?=$|[\s,.)|/])/i;

  if (App.createUniShopParser) {
    cpuBridge.register({
      id: "pixel-cpu",
      name: "Pixel (CPUs)",
      defaultUrl: "https://pixel.com.tm/index.php?route=product/category&path=114_57&limit=100",
      legacyUrls: ["https://pixel.com.tm/"],
      enabled: true,
      parseHtml: App.createUniShopParser({ source: "pixel", excludeRe: PIXEL_CPU_EXCLUDE_RE }),
      getDemoData() {
        return [
          { title: "Процессор | AMD Ryzen 5 7500F | AM5 | аналог i5-14400F", price: 2500, currency: "TMT", url: "https://pixel.com.tm/index.php?route=product/category&path=114_57&limit=100", source: "pixel" },
          { title: "Процессор | AMD Ryzen 5 5600X | AM4 | аналог i5-12400", price: 2600, currency: "TMT", url: "https://pixel.com.tm/index.php?route=product/category&path=114_57&limit=100", source: "pixel" },
          { title: "Процессор | Intel Core i5-14400F | LGA1700", price: 2900, currency: "TMT", url: "https://pixel.com.tm/index.php?route=product/category&path=114_57&limit=100", source: "pixel" }
        ];
      }
    });
  }

  if (App.createTmcarsFetcher && App.parseTmcarsHtml) {
    cpuBridge.register({
      id: "tmcars-cpu",
      name: "TMCars (CPUs)",
      defaultUrl: "https://tmcars.info/others/all/kompyuternaya-tehnika/komplektuyuschie-i-zapcasti?city=all&opts.pc_part_gornush=ppg_prosessor",
      legacyUrls: ["https://tmcars.info/"],
      enabled: true,
      parseHtml: App.parseTmcarsHtml,
      fetchListings: App.createTmcarsFetcher({ category: "cpu" }),
      getDemoData() {
        return [
          {
            id: "demo_tmc_cpu_1",
            title: "Intel core i5 12400F",
            price: 1750,
            currency: "TMT",
            url: "https://tmcars.info/others/all/kompyuternaya-tehnika/komplektuyuschie-i-zapcasti?city=all&opts.pc_part_gornush=ppg_prosessor",
            source: "tmcars",
            description: "Intel core i5-12400F arassaja kemi yok",
            needsAiAnalysis: true,
            needsAiFilter: true
          }
        ];
      }
    });
  }

  const OTHER_CPU_STORES = [
    {
      id: "sumbar-cpu",
      name: "Sumbar Computer (CPUs)",
      defaultUrl: "https://sumbar-computer.com/",
      enabled: false,
      source: "sumbar",
      demo: [
        { title: "Intel Core Ultra 7 265K LGA1851 BOX", price: 7800, currency: "TMT", url: "https://sumbar-computer.com/", source: "sumbar" },
        { title: "AMD Ryzen 9 7950X AM5 BOX", price: 9200, currency: "TMT", url: "https://sumbar-computer.com/", source: "sumbar" }
      ]
    }
  ];

  for (const s of OTHER_CPU_STORES) {
    cpuBridge.register({
      id: s.id,
      name: s.name,
      defaultUrl: s.defaultUrl,
      enabled: s.enabled,
      parseHtml: App.createGenericHtmlParser(s.source),
      getDemoData: () => s.demo
    });
  }
})((window.App = window.App || {}));
