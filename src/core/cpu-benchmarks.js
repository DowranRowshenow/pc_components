(function (App) {
  "use strict";

  const TC_CPU_CACHE_KEY = "gpu_ranker_cpu_tc_v1";
  const TC_CPU_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 h

  // ─── Build Technical City CPU URL ─────────────────────────────────────────
  function buildTcCpuUrl(name, tcPath) {
    if (tcPath) return `https://technical.city${tcPath}`;
    // Technical City keeps "Core-" and "Ryzen-" (e.g. /en/cpu/Core-i9-14900K, /en/cpu/Ryzen-7-7800X3D)
    const slug = name
      .replace(/^Intel\s+/i, "")
      .replace(/^AMD\s+/i, "")
      .replace(/\s+/g, "-");
    return `https://technical.city/en/cpu/${slug}`;
  }

  function normCpuKey(name = "") {
    return String(name)
      .toLowerCase()
      .replace(/\b(intel|amd)\b/gi, "")
      .replace(/[^a-z0-9]/g, "");
  }

  function detectCpuClass(name = "") {
    if (/\b(xeon|epyc|opteron|threadripper|lga\s*(?:2011|2066|1356|1366|3647|4189|4677)|sp3|sp5|strx4|e[357]-?\d{4})\b/i.test(name)) {
      return "server";
    }
    return "desktop";
  }

  // ─── Detect brand ─────────────────────────────────────────────────────────
  function detectCpuBrand(name) {
    if (/intel|core\s*[iI]\d|core\s*ultra|xeon|pentium|celeron/i.test(name)) return "Intel";
    if (/amd|ryzen|threadripper|epyc|athlon/i.test(name)) return "AMD";
    return "Other";
  }

  // ─── Build aliases ────────────────────────────────────────────────────────
  function buildCpuAliases(name) {
    const clean = name.toLowerCase().trim();
    const short = clean.replace(/^(intel\s+core\s+|amd\s+)/i, "").trim();
    const aliases = new Set([clean, short]);
    // also add without "processor" / "тray" / "box" suffixes
    const noSuffix = short.replace(/\s+(processor|cpu|tray|box|oem|mpk)\s*$/i, "").trim();
    if (noSuffix && noSuffix !== short) aliases.add(noSuffix);
    return Array.from(aliases);
  }

  // ─── Built-in CPU benchmark catalog ───────────────────────────────────────
  // Scores normalized to 100-point scale (Technical City CPU rating style)
  // Reference: Technical City CPU rating page scores (single + multi thread blended)
  const BASE = [
    // Intel Core Ultra 200 (Arrow Lake) Desktop
    { name: "Intel Core Ultra 9 285K", brand: "Intel", score: 97.5 },
    { name: "Intel Core Ultra 7 265K", brand: "Intel", score: 91.0 },
    { name: "Intel Core Ultra 7 265KF", brand: "Intel", score: 90.5 },
    { name: "Intel Core Ultra 5 245K", brand: "Intel", score: 83.0 },
    { name: "Intel Core Ultra 5 245KF", brand: "Intel", score: 82.5 },
    // Intel Core 14th Gen (Raptor Lake Refresh) Desktop
    { name: "Intel Core i9-14900K", brand: "Intel", score: 96.2 },
    { name: "Intel Core i9-14900KF", brand: "Intel", score: 95.8 },
    { name: "Intel Core i9-14900KS", brand: "Intel", score: 97.0 },
    { name: "Intel Core i9-14900F", brand: "Intel", score: 88.0 },
    { name: "Intel Core i9-14900", brand: "Intel", score: 87.5 },
    { name: "Intel Core i7-14700K", brand: "Intel", score: 90.5 },
    { name: "Intel Core i7-14700KF", brand: "Intel", score: 90.0 },
    { name: "Intel Core i7-14700F", brand: "Intel", score: 84.0 },
    { name: "Intel Core i7-14700", brand: "Intel", score: 83.5 },
    { name: "Intel Core i5-14600K", brand: "Intel", score: 79.0 },
    { name: "Intel Core i5-14600KF", brand: "Intel", score: 78.5 },
    { name: "Intel Core i5-14600", brand: "Intel", score: 70.5 },
    { name: "Intel Core i5-14500", brand: "Intel", score: 68.0 },
    { name: "Intel Core i5-14400F", brand: "Intel", score: 61.5 },
    { name: "Intel Core i5-14400", brand: "Intel", score: 61.0 },
    { name: "Intel Core i3-14100F", brand: "Intel", score: 43.0 },
    { name: "Intel Core i3-14100", brand: "Intel", score: 43.5 },
    // Intel Core 13th Gen (Raptor Lake) Desktop
    { name: "Intel Core i9-13900K", brand: "Intel", score: 95.0 },
    { name: "Intel Core i9-13900KF", brand: "Intel", score: 94.5 },
    { name: "Intel Core i9-13900KS", brand: "Intel", score: 96.0 },
    { name: "Intel Core i9-13900F", brand: "Intel", score: 86.0 },
    { name: "Intel Core i9-13900", brand: "Intel", score: 85.5 },
    { name: "Intel Core i7-13700K", brand: "Intel", score: 88.5 },
    { name: "Intel Core i7-13700KF", brand: "Intel", score: 88.0 },
    { name: "Intel Core i7-13700F", brand: "Intel", score: 81.5 },
    { name: "Intel Core i7-13700", brand: "Intel", score: 81.0 },
    { name: "Intel Core i5-13600K", brand: "Intel", score: 77.0 },
    { name: "Intel Core i5-13600KF", brand: "Intel", score: 76.5 },
    { name: "Intel Core i5-13500", brand: "Intel", score: 66.0 },
    { name: "Intel Core i5-13490F", brand: "Intel", score: 61.5 },
    { name: "Intel Core i5-13400F", brand: "Intel", score: 59.5 },
    { name: "Intel Core i5-13400", brand: "Intel", score: 59.0 },
    { name: "Intel Core i3-13100F", brand: "Intel", score: 41.5 },
    { name: "Intel Core i3-13100", brand: "Intel", score: 42.0 },
    // Intel Core 12th Gen (Alder Lake) Desktop
    { name: "Intel Core i9-12900K", brand: "Intel", score: 86.0 },
    { name: "Intel Core i9-12900KF", brand: "Intel", score: 85.5 },
    { name: "Intel Core i9-12900F", brand: "Intel", score: 79.0 },
    { name: "Intel Core i9-12900", brand: "Intel", score: 78.5 },
    { name: "Intel Core i7-12700K", brand: "Intel", score: 79.5 },
    { name: "Intel Core i7-12700KF", brand: "Intel", score: 79.0 },
    { name: "Intel Core i7-12700F", brand: "Intel", score: 73.0 },
    { name: "Intel Core i7-12700", brand: "Intel", score: 72.5 },
    { name: "Intel Core i5-12600K", brand: "Intel", score: 68.5 },
    { name: "Intel Core i5-12600KF", brand: "Intel", score: 68.0 },
    { name: "Intel Core i5-12500", brand: "Intel", score: 56.5 },
    { name: "Intel Core i5-12490F", brand: "Intel", score: 57.5 },
    { name: "Intel Core i5-12400F", brand: "Intel", score: 55.0 },
    { name: "Intel Core i5-12400", brand: "Intel", score: 55.5 },
    { name: "Intel Core i3-12100F", brand: "Intel", score: 38.5 },
    { name: "Intel Core i3-12100", brand: "Intel", score: 39.0 },
    // Intel Core 11th Gen (Rocket Lake) Desktop
    { name: "Intel Core i9-11900K", brand: "Intel", score: 62.0 },
    { name: "Intel Core i9-11900KF", brand: "Intel", score: 61.5 },
    { name: "Intel Core i9-11900F", brand: "Intel", score: 58.5 },
    { name: "Intel Core i7-11700K", brand: "Intel", score: 55.0 },
    { name: "Intel Core i7-11700KF", brand: "Intel", score: 54.5 },
    { name: "Intel Core i7-11700F", brand: "Intel", score: 51.5 },
    { name: "Intel Core i5-11600K", brand: "Intel", score: 48.5 },
    { name: "Intel Core i5-11400F", brand: "Intel", score: 44.5 },
    { name: "Intel Core i5-11400", brand: "Intel", score: 45.0 },
    // Intel Core 10th Gen (Comet Lake) Desktop
    { name: "Intel Core i9-10900K", brand: "Intel", score: 52.5 },
    { name: "Intel Core i9-10900F", brand: "Intel", score: 49.0 },
    { name: "Intel Core i7-10700K", brand: "Intel", score: 48.0 },
    { name: "Intel Core i7-10700F", brand: "Intel", score: 45.0 },
    { name: "Intel Core i7-10700", brand: "Intel", score: 45.5 },
    { name: "Intel Core i5-10600K", brand: "Intel", score: 40.5 },
    { name: "Intel Core i5-10400F", brand: "Intel", score: 36.0 },
    { name: "Intel Core i5-10400", brand: "Intel", score: 36.5 },
    { name: "Intel Core i3-10100F", brand: "Intel", score: 28.0 },
    { name: "Intel Core i3-10100", brand: "Intel", score: 28.5 },
    // Intel Core 9th Gen (Coffee Lake Refresh) Desktop
    { name: "Intel Core i5-9600KF", brand: "Intel", score: 34.0 },
    { name: "Intel Core i5-9400F", brand: "Intel", score: 29.0 },
    { name: "Intel Core i3-9100F", brand: "Intel", score: 22.0 },
    // Intel Core 7th / 6th Gen (Kaby Lake / Skylake) Desktop
    { name: "Intel Core i7-7700", brand: "Intel", score: 25.5 },
    { name: "Intel Core i5-7600", brand: "Intel", score: 20.5 },
    { name: "Intel Core i7-6700", brand: "Intel", score: 23.0 },
    { name: "Intel Core i5-6600", brand: "Intel", score: 18.5 },
    { name: "Intel Core i3-6100T", brand: "Intel", score: 11.0 },
    { name: "Intel Core i3-6100", brand: "Intel", score: 12.5 },
    // Intel Core 4th / 3rd / 2nd Gen (Haswell / Ivy / Sandy Bridge) Desktop
    { name: "Intel Core i7-4790", brand: "Intel", score: 21.5 },
    { name: "Intel Core i5-4590", brand: "Intel", score: 16.0 },
    { name: "Intel Core i5-4440", brand: "Intel", score: 15.2 },
    { name: "Intel Core i5-4430", brand: "Intel", score: 14.8 },
    { name: "Intel Core i3-4160", brand: "Intel", score: 11.2 },
    { name: "Intel Core i7-3770", brand: "Intel", score: 18.5 },
    { name: "Intel Core i5-3570", brand: "Intel", score: 14.5 },
    { name: "Intel Core i5-3550", brand: "Intel", score: 14.0 },
    { name: "Intel Core i5-3330", brand: "Intel", score: 13.0 },
    { name: "Intel Core i3-3240", brand: "Intel", score: 9.5 },
    { name: "Intel Core i7-2700K", brand: "Intel", score: 16.5 },
    { name: "Intel Core i5-2500", brand: "Intel", score: 12.0 },
    { name: "Intel Core i3-2130", brand: "Intel", score: 8.5 },
    // AMD Ryzen 9000 (Zen 5) Desktop
    { name: "AMD Ryzen 9 9950X3D", brand: "AMD", score: 99.6 },
    { name: "AMD Ryzen 9 9950X", brand: "AMD", score: 99.0 },
    { name: "AMD Ryzen 9 9900X3D", brand: "AMD", score: 95.0 },
    { name: "AMD Ryzen 9 9900X", brand: "AMD", score: 93.0 },
    { name: "AMD Ryzen 7 9800X3D", brand: "AMD", score: 90.0 },
    { name: "AMD Ryzen 7 9700X", brand: "AMD", score: 85.5 },
    { name: "AMD Ryzen 5 9600X", brand: "AMD", score: 76.0 },
    { name: "AMD Ryzen 5 9600", brand: "AMD", score: 73.0 },
    // AMD Ryzen 7000 (Zen 4) Desktop
    { name: "AMD Ryzen 9 7950X3D", brand: "AMD", score: 98.5 },
    { name: "AMD Ryzen 9 7950X", brand: "AMD", score: 98.0 },
    { name: "AMD Ryzen 9 7900X3D", brand: "AMD", score: 90.5 },
    { name: "AMD Ryzen 9 7900X", brand: "AMD", score: 92.0 },
    { name: "AMD Ryzen 9 7900", brand: "AMD", score: 88.0 },
    { name: "AMD Ryzen 7 7800X3D", brand: "AMD", score: 83.0 },
    { name: "AMD Ryzen 7 7700X", brand: "AMD", score: 82.0 },
    { name: "AMD Ryzen 7 7700", brand: "AMD", score: 78.5 },
    { name: "AMD Ryzen 5 7600X", brand: "AMD", score: 73.5 },
    { name: "AMD Ryzen 5 7600", brand: "AMD", score: 70.0 },
    { name: "AMD Ryzen 5 7500F", brand: "AMD", score: 68.0 },
    // AMD Ryzen 5000 (Zen 3) Desktop
    { name: "AMD Ryzen 9 5950X", brand: "AMD", score: 85.0 },
    { name: "AMD Ryzen 9 5900X", brand: "AMD", score: 78.5 },
    { name: "AMD Ryzen 9 5900", brand: "AMD", score: 74.5 },
    { name: "AMD Ryzen 7 5800X3D", brand: "AMD", score: 69.5 },
    { name: "AMD Ryzen 7 5800X", brand: "AMD", score: 65.0 },
    { name: "AMD Ryzen 7 5800", brand: "AMD", score: 63.0 },
    { name: "AMD Ryzen 7 5700X3D", brand: "AMD", score: 66.0 },
    { name: "AMD Ryzen 7 5700X", brand: "AMD", score: 61.5 },
    { name: "AMD Ryzen 7 5700G", brand: "AMD", score: 59.0 },
    { name: "AMD Ryzen 5 5600X", brand: "AMD", score: 56.0 },
    { name: "AMD Ryzen 5 5600", brand: "AMD", score: 54.0 },
    { name: "AMD Ryzen 5 5600G", brand: "AMD", score: 53.0 },
    { name: "AMD Ryzen 5 5500", brand: "AMD", score: 46.0 },
    { name: "AMD Ryzen 3 5300G", brand: "AMD", score: 34.5 },
    // AMD Ryzen 3000 (Zen 2) Desktop
    { name: "AMD Ryzen 9 3950X", brand: "AMD", score: 68.0 },
    { name: "AMD Ryzen 9 3900X", brand: "AMD", score: 63.0 },
    { name: "AMD Ryzen 7 3800X", brand: "AMD", score: 55.0 },
    { name: "AMD Ryzen 7 3700X", brand: "AMD", score: 52.5 },
    { name: "AMD Ryzen 5 3600X", brand: "AMD", score: 46.5 },
    { name: "AMD Ryzen 5 3600", brand: "AMD", score: 44.5 },
    { name: "AMD Ryzen 5 3500X", brand: "AMD", score: 37.0 },
    { name: "AMD Ryzen 3 3300X", brand: "AMD", score: 32.0 },
    { name: "AMD Ryzen 3 3100", brand: "AMD", score: 29.5 }
  ].map((c) => ({ ...c, tcUrl: buildTcCpuUrl(c.name, null) }));

  let activeList = [];
  let matchers = [];

  // ─── Normalize messy titles before matching ────────────────────────────────
  function normalizeTitle(title) {
    return title
      .replace(/\bIntel\s+Ultra\s+/gi, "Intel Core Ultra ")       // Intel Ultra 7 265K -> Intel Core Ultra 7 265K
      .replace(/\b(i[3579])[-–\s]+(\d{4,5}[a-z]*)\b/gi, "$1-$2") // i5 12400F -> i5-12400F
      .replace(/\bR([3579])\s+(\d{4}[a-z0-9]*)\b/gi, "Ryzen $1 $2") // R5 5600X -> Ryzen 5 5600X
      .replace(/\b(ryzen\s*)([3579])\s+(\d{4})/gi, "ryzen $2 $3")
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function dedupeCpuList(list) {
    const out = [];
    const seen = new Set();
    for (const item of list) {
      const k = normCpuKey(item.name);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push(item);
    }
    return out;
  }

  function rebuildMatchers(list) {
    activeList = dedupeCpuList(list).map((c) => {
      // Fix any legacy cached URLs that stripped "Core-" (e.g. /en/cpu/i9-14900K -> /en/cpu/Core-i9-14900K)
      const fixedUrl = c.tcPath
        ? buildTcCpuUrl(c.name, c.tcPath)
        : (c.tcUrl && /\/en\/cpu\/(?:i[3579]|Ultra)-/i.test(c.tcUrl) ? buildTcCpuUrl(c.name, null) : (c.tcUrl || buildTcCpuUrl(c.name, null)));
      return {
        ...c,
        brand: c.brand || detectCpuBrand(c.name),
        cpuClass: c.cpuClass || detectCpuClass(c.name),
        aliases: c.aliases || buildCpuAliases(c.name),
        tcUrl: fixedUrl
      };
    });
    matchers = activeList
      .flatMap((cpu) =>
        cpu.aliases.map((alias) => {
          const escaped = escapeRegExp(alias.trim()).replace(/\s+/g, "\\s*");
          return {
            alias,
            re: new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, "i"),
            cpu
          };
        })
      )
      .sort((a, b) => b.alias.length - a.alias.length);
  }

  function matchRegex(title) {
    const norm = normalizeTitle(title);
    for (const m of matchers) {
      if (m.re.test(norm)) return m.cpu;
    }
    return null;
  }

  // ─── Parse Technical City CPU rating HTML ─────────────────────────────────
  function parseTcCpuHtml(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const rows = doc.querySelectorAll("tr[data-id]");
    const out = [];
    for (const row of rows) {
      const link = row.querySelector("td:nth-child(2) a[href]");
      const img = row.querySelector("img.item_photo");
      const name = img?.getAttribute("title")?.trim() || link?.textContent?.trim();
      const href = link?.getAttribute("href") || null;
      const form = row.querySelector("td:nth-child(3) i")?.getAttribute("title") || "";
      const tds = row.querySelectorAll("td");
      const score = parseFloat(tds[3]?.textContent?.trim());
      if (!name || !Number.isFinite(score)) continue;
      if (/mobile|laptop/i.test(form) || /\b(mobile|laptop|u$|h$|hx$)\b/i.test(name)) continue;
      out.push({ name, brand: detectCpuBrand(name), cpuClass: detectCpuClass(name), score, tcUrl: buildTcCpuUrl(name, href), tcPath: href });
    }
    return out;
  }

  // ─── Sync from Technical City CPU rating ─────────────────────────────────
  async function syncFromTechCity(proxyBase, pages = 2) {
    const all = [];
    const seen = new Set();
    const paths = ["/en/cpu/rating", "/en/cpu/intel-rating", "/en/cpu/amd-rating"];
    for (const p of paths) {
      for (let pg = 1; pg <= pages; pg++) {
        const target = `https://technical.city${p}${pg > 1 ? `?pg=${pg}` : ""}`;
        const url = proxyBase ? `${proxyBase}${encodeURIComponent(target)}` : target;
        try {
          const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
          if (!res.ok) continue;
          const html = await res.text();
          for (const r of parseTcCpuHtml(html)) {
            const k = normCpuKey(r.name);
            if (k && !seen.has(k)) { seen.add(k); all.push(r); }
          }
        } catch { /* continue other pages */ }
      }
    }
    if (all.length > 10) {
      const merged = [...all];
      for (const b of BASE) {
        const k = normCpuKey(b.name);
        if (k && !seen.has(k)) { seen.add(k); merged.push(b); }
      }
      rebuildMatchers(merged);
      try { localStorage.setItem(TC_CPU_CACHE_KEY, JSON.stringify({ ts: Date.now(), list: merged })); } catch { /* quota */ }
      return { count: all.length, total: merged.length };
    }
    return { count: 0, total: activeList.length };
  }

  function isTechCityCached() {
    try {
      const raw = JSON.parse(localStorage.getItem(TC_CPU_CACHE_KEY) || "null");
      return !!(raw?.list?.length && Date.now() - raw.ts < TC_CPU_CACHE_TTL);
    } catch { return false; }
  }

  function cacheTimestamp() {
    try {
      const raw = JSON.parse(localStorage.getItem(TC_CPU_CACHE_KEY) || "null");
      return raw?.ts || null;
    } catch { return null; }
  }

  // ─── Init ─────────────────────────────────────────────────────────────────
  (function loadCachedOrBase() {
    try {
      const raw = JSON.parse(localStorage.getItem(TC_CPU_CACHE_KEY) || "null");
      if (raw?.list?.length && Date.now() - raw.ts < TC_CPU_CACHE_TTL) {
        rebuildMatchers([...raw.list, ...BASE]);
        return;
      }
    } catch { /* corrupt */ }
    rebuildMatchers(BASE);
  })();

  App.cpuBenchmarks = {
    get list() { return activeList; },
    matchRegex,
    syncFromTechCity,
    normalizeTitle,
    isTechCityCached,
    cacheTimestamp
  };
})((window.App = window.App || {}));
