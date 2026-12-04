(function (App) {
  "use strict";

  const API_URL = "https://www.gold-computers.com/back/api/v1/products/page?category=20";
  const STORAGE_BASE = "http://admin.gold-computers.com/storage/";
  const PRODUCT_BASE = "https://www.gold-computers.com/product/";

  const NON_COMPONENT_RE = /\b(системный\s*блок|mini\s*pc|gaming\s*pc|корпус|udimm|ddr[45]\s+up\s+to\s+0|kit\s*\(\d+gb)\b/i;
  const MB_EXCLUDE_RE = /\b(системный\s*блок|mini\s*pc|gaming\s*pc|корпус|udimm|kit\s*\(\d+gb|\brtx\s*\d|\bgtx\s*\d|\brx\s*\d|processor)\b/i;
  const MB_RE = /\b(материнская|мп\s+|motherboard|mainboard|socket\s*am[45]|lga\s*(?:1700|1851|1200)|[zxba]\d{3}e?\b)/i;
  const GPU_RE = /\b(geforce|radeon|rtx\s*\d|gtx\s*\d|rx\s*\d{3,4}|arc\s*[ab]\d{3})\b/i;
  const CPU_RE = /\b(processor|core\s*i[3579]-\d|core\s*ultra|ryzen\s*[3579]|threadripper|epyc|xeon)\b/i;

  function buildImageUrls(row) {
    const urls = [];
    const seen = new Set();
    const pushImg = (rel) => {
      const clean = String(rel || "").trim().replace(/^\/+/, "");
      if (!clean) return;
      const full = /^https?:\/\//i.test(clean) ? clean : STORAGE_BASE + clean;
      if (!seen.has(full)) {
        seen.add(full);
        urls.push(full);
      }
    };
    pushImg(row.image);
    pushImg(row.image2);
    if (Array.isArray(row.images)) {
      for (const im of row.images) pushImg(im?.image);
    }
    return urls;
  }

  function isTargetCategory(name, category) {
    if (!name) return false;
    if (category === "mb") return !MB_EXCLUDE_RE.test(name) && MB_RE.test(name);
    if (NON_COMPONENT_RE.test(name) || MB_RE.test(name)) return false;
    if (category === "gpu") return GPU_RE.test(name) && !/\b(processor|core\s*i[3579]|ryzen)\b/i.test(name);
    return CPU_RE.test(name);
  }

  function parseGoldJson(text, baseUrl, category) {
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      return [];
    }
    const rows = Array.isArray(json?.products?.data) ? json.products.data : [];
    const out = [];
    const seen = new Set();

    for (const row of rows) {
      if (row.in_stok === false) continue;
      const title = String(row.name || "").replace(/\s+/g, " ").trim();
      if (!isTargetCategory(title, category) || seen.has(title)) continue;

      const disc = Number(row.discounted_price);
      const sell = Number(row.sell_price);
      const base = Number(row.price);
      const price = (Number.isFinite(disc) && disc > 0 ? disc : null) ||
        (Number.isFinite(sell) && sell > 0 ? sell : null) ||
        (Number.isFinite(base) && base > 0 ? base : null);
      if (!price) continue;

      seen.add(title);
      const images = buildImageUrls(row);
      const url = row.slug ? PRODUCT_BASE + row.slug : baseUrl;

      out.push({
        title,
        price,
        currency: "TMT",
        url,
        image: images[0] || null,
        images,
        source: "gold-computers"
      });
    }
    return out;
  }

  function createGoldFetcher(category) {
    return async function fetchListings(proxyBase, targetUrl) {
      const base = targetUrl || API_URL;
      const out = [];
      const seen = new Set();
      let lastPage = 1;

      for (let pg = 1; pg <= lastPage && pg <= 5; pg++) {
        const pageUrl = `${base}${base.includes("?") ? "&" : "?"}page=${pg}`;
        const reqUrl = proxyBase ? `${proxyBase}${encodeURIComponent(pageUrl)}` : pageUrl;
        const res = await fetch(reqUrl, { signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        let json;
        try { json = JSON.parse(text); } catch { break; }
        lastPage = Number(json?.products?.meta?.last_page || 1);

        for (const item of parseGoldJson(text, pageUrl, category)) {
          if (!seen.has(item.title)) {
            seen.add(item.title);
            out.push(item);
          }
        }
      }
      return out;
    };
  }

  App.parseGoldJson = parseGoldJson;
  App.createGoldFetcher = createGoldFetcher;

  // GPU bridge
  App.bridgeManager.register({
    id: "gold-computers",
    name: "Gold Computers",
    defaultUrl: API_URL,
    enabled: true,
    parseHtml: (text, baseUrl) => parseGoldJson(text, baseUrl, "gpu"),
    fetchListings: createGoldFetcher("gpu"),
    getDemoData() {
      return [
        { title: "ASUS PRIME GeForce RTX 5070 12GB GDDR7 OC Edition", price: 19169, currency: "TMT", url: PRODUCT_BASE + "asus-prime-geforce-rtx-5070-12gb-gddr7-oc-edition", source: "gold-computers" }
      ];
    }
  });

  // CPU bridge
  if (App.cpuBridgeManager) {
    App.cpuBridgeManager.register({
      id: "gold-computers-cpu",
      name: "Gold Computers (CPUs)",
      defaultUrl: API_URL,
      enabled: true,
      parseHtml: (text, baseUrl) => parseGoldJson(text, baseUrl, "cpu"),
      fetchListings: createGoldFetcher("cpu"),
      getDemoData() {
        return [
          { title: "AMD Ryzen 7 7800X3D AM5 Socket Gaming Processor", price: 5299, currency: "TMT", url: PRODUCT_BASE + "amd-ryzen-7-7800x3d", source: "gold-computers" },
          { title: "Intel Core i5-14400F LGA1700 Processor", price: 3230, currency: "TMT", url: PRODUCT_BASE + "intel-core-i5-14400f", source: "gold-computers" }
        ];
      }
    });
  }
})((window.App = window.App || {}));
