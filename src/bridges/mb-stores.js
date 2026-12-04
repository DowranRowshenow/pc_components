(function (App) {
  "use strict";

  const mbBridge = App.mbBridgeManager;
  if (!mbBridge) return;

  const MB_EXCLUDE_RE = /(?:^|[\s,|(/])(процессор|видеокарта|корпус|кулер|термопаста|оперативная\s+память|блок\s+питания)(?=$|[\s,.)|/])/i;

  if (App.parseEzberHtml) {
    mbBridge.register({
      id: "ezber-mb",
      name: "Ezber (Motherboards)",
      defaultUrl: "https://ezber.com.tm/materinskie-platy",
      enabled: true,
      parseHtml: (html, baseUrl) => App.parseUniShopHtml(html, baseUrl, { source: "ezber", excludeRe: MB_EXCLUDE_RE }),
      getDemoData: () => [
        { title: "Материнская плата ASUS PRIME B650M-K AM5 DDR5", price: 3200, currency: "TMT", url: "https://ezber.com.tm/materinskie-platy", source: "ezber" },
        { title: "Материнская плата MSI PRO B760M-P DDR4 LGA1700", price: 2450, currency: "TMT", url: "https://ezber.com.tm/materinskie-platy", source: "ezber" }
      ]
    });
  }

  if (App.parseNtsHtml) {
    mbBridge.register({
      id: "nts-mb",
      name: "NTS Computers (Motherboards)",
      defaultUrl: "https://www.nts-computers.com/hardware/mainboard/",
      enabled: true,
      parseHtml: (html, baseUrl) => App.parseNtsHtml(html, baseUrl, { excludeRe: MB_EXCLUDE_RE }),
      getDemoData: () => []
    });
  }

  if (App.createGoldFetcher && App.parseGoldJson) {
    const GOLD_API = "https://www.gold-computers.com/back/api/v1/products/page?category=20";
    mbBridge.register({
      id: "gold-computers-mb",
      name: "Gold Computers (Motherboards)",
      defaultUrl: GOLD_API,
      enabled: true,
      parseHtml: (text, baseUrl) => App.parseGoldJson(text, baseUrl, "mb"),
      fetchListings: App.createGoldFetcher("mb"),
      getDemoData: () => [
        { title: "GIGABYTE X870 GAMING X WIFI7 (Socket AM5 | 4xDDR5)", price: 5700, currency: "TMT", url: GOLD_API, source: "gold-computers" }
      ]
    });
  }

  if (App.createNazarlyFetcher && App.parseNazarlyHtml) {
    const NAZARLY_MB_URL = "https://nazarly-store.com.tm/ru/catalog/components/motherboards";
    mbBridge.register({
      id: "nazarly-mb",
      name: "Nazarly Store (Motherboards)",
      defaultUrl: NAZARLY_MB_URL,
      enabled: true,
      parseHtml: (html, baseUrl) => App.parseNazarlyHtml(html, baseUrl, { excludeRe: MB_EXCLUDE_RE }),
      fetchListings: App.createNazarlyFetcher({ defaultUrl: NAZARLY_MB_URL, excludeRe: MB_EXCLUDE_RE }),
      getDemoData: () => []
    });
  }

  if (App.createNotebookMerkeziFetcher && App.parseNotebookMerkeziHtml) {
    const NM_MB_URL = "https://notebookmerkezi.com.tm/product-category/components/motherboards/";
    mbBridge.register({
      id: "notebookmerkezi-mb",
      name: "Notebook Merkezi (Motherboards)",
      defaultUrl: NM_MB_URL,
      enabled: true,
      parseHtml: (html, baseUrl) => App.parseNotebookMerkeziHtml(html, baseUrl, { excludeRe: MB_EXCLUDE_RE }),
      fetchListings: App.createNotebookMerkeziFetcher({ defaultUrl: NM_MB_URL, excludeRe: MB_EXCLUDE_RE }),
      getDemoData: () => []
    });
  }

  if (App.createSabtmFetcher && App.parseSabtmHtml) {
    const SAB_MB_URL = "https://sabtm.com.tm/product-category/komplektujushhie-dlja-pk/materinskie-platy/";
    mbBridge.register({
      id: "sabtm-mb",
      name: "SAB.tm (Motherboards)",
      defaultUrl: SAB_MB_URL,
      enabled: true,
      parseHtml: (html, baseUrl) => App.parseSabtmHtml(html, baseUrl, { excludeRe: MB_EXCLUDE_RE }),
      fetchListings: App.createSabtmFetcher({ defaultUrl: SAB_MB_URL, excludeRe: MB_EXCLUDE_RE }),
      getDemoData: () => []
    });
  }

  if (App.createYlymFetcher && App.parseYlymHtml) {
    const YLYM_MB_URL = "https://ylym.com.tm/product-categories/enelik-plata";
    mbBridge.register({
      id: "ylym-mb",
      name: "Ylym (Motherboards)",
      defaultUrl: YLYM_MB_URL,
      enabled: true,
      parseHtml: (html, baseUrl) => App.parseYlymHtml(html, baseUrl, { excludeRe: MB_EXCLUDE_RE }),
      fetchListings: App.createYlymFetcher({ defaultUrl: YLYM_MB_URL, excludeRe: MB_EXCLUDE_RE }),
      getDemoData: () => []
    });
  }

  if (App.createAkyolFetcher && App.parseAkyolHtml) {
    const AKYOL_MB_URL = "https://akyol.com.tm/category/1/PC_Components/Motherboards/";
    mbBridge.register({
      id: "akyol-mb",
      name: "Akyol (Motherboards)",
      defaultUrl: AKYOL_MB_URL,
      enabled: true,
      parseHtml: (html, baseUrl) => App.parseAkyolHtml(html, baseUrl, { excludeRe: MB_EXCLUDE_RE }),
      fetchListings: App.createAkyolFetcher({ defaultUrl: AKYOL_MB_URL, excludeRe: MB_EXCLUDE_RE }),
      getDemoData: () => []
    });
  }

  if (App.parseSumbarHtml) {
    mbBridge.register({
      id: "sumbar-mb",
      name: "Sumbar Computer (Motherboards)",
      defaultUrl: "https://sumbar-computer.com/categories/materinskie-platy-mbd",
      enabled: true,
      parseHtml: (html, baseUrl) => App.parseSumbarHtml(html, baseUrl, { excludeRe: MB_EXCLUDE_RE }),
      getDemoData: () => []
    });
  }
})((window.App = window.App || {}));
