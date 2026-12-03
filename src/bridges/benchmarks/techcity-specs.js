import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.resolve(__dirname, "../../../.cache");

const memoryCaches = {
  cpu: null,
  gpu: null
};
const inFlight = new Map();

function cachePath(category) {
  return path.join(CACHE_DIR, category === "cpu" ? "specs_cpu.json" : "specs_gpu.json");
}

function normKey(name) {
  return String(name || "").toLowerCase().replace(/\s+/g, " ").trim();
}

async function loadCache(category) {
  if (memoryCaches[category]) return memoryCaches[category];
  try {
    const raw = await fs.readFile(cachePath(category), "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      memoryCaches[category] = parsed;
      return parsed;
    }
  } catch {
    // Absent or corrupt
  }
  memoryCaches[category] = {};
  return memoryCaches[category];
}

async function saveCache(category) {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(cachePath(category), JSON.stringify(memoryCaches[category] || {}), "utf8");
  } catch (err) {
    console.warn(`[TechCity Specs] Failed to save ${category} cache:`, err?.message || err);
  }
}

export async function clearTechCitySpecsCache(category = null) {
  const cats = category ? [category] : ["cpu", "gpu"];
  for (const c of cats) {
    memoryCaches[c] = {};
    try {
      await fs.unlink(cachePath(c));
    } catch {
      // Ignore if absent
    }
  }
}

function buildDirectUrl(category, name) {
  const cleaned = String(name || "").trim();
  if (category === "cpu") {
    const slug = cleaned.replace(/^Intel\s+/i, "").replace(/^AMD\s+/i, "").replace(/\s+/g, "-");
    return `https://technical.city/en/cpu/${slug}`;
  }
  const slug = cleaned.replace(/^NVIDIA\s+/i, "").replace(/^AMD\s+/i, "").replace(/^Intel\s+/i, "").replace(/\s+/g, "-");
  return `https://technical.city/en/video/${slug}`;
}

async function fetchHtml(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(20_000),
    redirect: "follow",
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9"
    }
  });
  if (!res.ok) return { ok: false, status: res.status, html: "" };
  return { ok: true, status: res.status, html: await res.text() };
}

async function resolvePageHtml(category, name, explicitUrl) {
  const candidates = [];
  if (explicitUrl && /^https:\/\/technical\.city\/en\/(cpu|video)\//i.test(explicitUrl)) {
    candidates.push(explicitUrl);
  }
  const direct = buildDirectUrl(category, name);
  if (!candidates.includes(direct)) candidates.push(direct);

  for (const url of candidates) {
    const res = await fetchHtml(url);
    if (res.ok && res.html.includes("<table")) {
      return { url, html: res.html };
    }
  }

  // Fallback: search Technical City
  const prefix = category === "cpu" ? "/en/cpu/" : "/en/video/";
  const searchUrl = `https://technical.city/en/search?q=${encodeURIComponent(name)}`;
  const searchRes = await fetchHtml(searchUrl);
  if (searchRes.ok) {
    const $ = cheerio.load(searchRes.html);
    let foundHref = null;
    $(`a[href^="${prefix}"]`).each((_, a) => {
      if (foundHref) return;
      const href = $(a).attr("href");
      if (href && !/rating|compare|search/i.test(href)) {
        foundHref = href;
      }
    });
    if (foundHref) {
      const target = `https://technical.city${foundHref}`;
      const pageRes = await fetchHtml(target);
      if (pageRes.ok && pageRes.html.includes("<table")) {
        return { url: target, html: pageRes.html };
      }
    }
  }

  return null;
}

function parseFirstNumber(str) {
  const m = String(str || "").replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

function parseReleaseYear(str) {
  const m = String(str || "").match(/\b(19\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : null;
}

function parseCpuRows(kv) {
  const cores = parseFirstNumber(kv["physical cores"]);
  const threads = parseFirstNumber(kv["threads"]);
  const tdp = parseFirstNumber(kv["power consumption (tdp)"]);

  let cacheL3 = null;
  if (kv["l3 cache"]) {
    const val = parseFirstNumber(kv["l3 cache"]);
    if (val !== null) {
      cacheL3 = /\bkb\b/i.test(kv["l3 cache"]) ? Math.round(val / 1024) : val;
    }
  }

  let socket = kv["socket"] || "";
  if (socket) {
    socket = socket.replace(/^FC/i, "").replace(/^Socket\s+/i, "").trim();
  }

  let arch = kv["architecture codename"] || kv["architecture"] || "";
  if (arch) {
    arch = arch.replace(/\s*\(\d{4}(?:[−-]\d{4})?\)\s*$/, "").trim();
  }

  let ddr = "";
  const memTypes = kv["supported memory types"] || "";
  if (memTypes) {
    const has5 = /ddr5/i.test(memTypes);
    const has4 = /ddr4/i.test(memTypes);
    const has3 = /ddr3/i.test(memTypes);
    if (has5 && has4) ddr = "DDR4/5";
    else if (has5) ddr = "DDR5";
    else if (has4) ddr = "DDR4";
    else if (has3) ddr = "DDR3";
  }

  let pcie = "";
  const pcieRaw = kv["pcie version"] || "";
  if (pcieRaw) {
    if (/5\.0/.test(pcieRaw)) pcie = "PCIe 5.0";
    else if (/4\.0/.test(pcieRaw)) pcie = "PCIe 4.0";
    else if (/3\.0/.test(pcieRaw)) pcie = "PCIe 3.0";
  }

  const igpuRaw = kv["integrated graphics"] || kv["integrated gpu"] || "";
  const igpu = Boolean(igpuRaw && !/^[-–—]|^(no|none)$/i.test(igpuRaw.trim()));

  return {
    cores: cores ? Math.round(cores) : null,
    threads: threads ? Math.round(threads) : null,
    tdp: tdp ? Math.round(tdp) : null,
    cacheL3,
    socket: socket || null,
    arch: arch || null,
    ddr: ddr || null,
    pcie: pcie || null,
    igpu,
    igpuNote: igpu ? igpuRaw : "",
    baseClock: kv["base clock speed"] || null,
    boostClock: kv["boost clock speed"] || null,
    releaseYear: parseReleaseYear(kv["release date"])
  };
}

function parseGpuRows(kv) {
  let arch = kv["architecture"] || "";
  if (arch) arch = arch.replace(/\s*\(\d{4}(?:[−-]\d{4})?\)\s*$/, "").trim();

  const vramRaw = kv["maximum ram amount"] || kv["memory size"] || "";
  const vramGb = parseFirstNumber(vramRaw);
  const vramType = kv["memory type"] || "";
  const busWidth = kv["memory bus width"] || "";
  const tdp = parseFirstNumber(kv["power consumption (tdp)"]);
  const cudaCores = parseFirstNumber(kv["pipelines / cuda cores"] || kv["shading units"]);
  const rtCores = parseFirstNumber(kv["ray tracing cores"]);
  const dlssRaw = kv["dlss"] || "";
  const hasDlss = Boolean(dlssRaw && !/^[-–—]|^(no|none)$/i.test(dlssRaw.trim()));
  const hasRt = Boolean(rtCores && rtCores > 0);

  return {
    arch: arch || null,
    vramGb: vramGb || null,
    vramType: vramType || null,
    vramDisplay: vramGb ? `${vramGb} GB${vramType ? ` ${vramType}` : ""}` : null,
    busWidth: busWidth || null,
    tdp: tdp ? Math.round(tdp) : null,
    cudaCores: cudaCores ? Math.round(cudaCores) : null,
    rtCores: rtCores ? Math.round(rtCores) : null,
    hasRt,
    hasDlss,
    releaseYear: parseReleaseYear(kv["release date"])
  };
}

function parseSpecHtml(category, html) {
  const $ = cheerio.load(html);
  const kv = {};
  $("table tr").each((_, tr) => {
    const tds = $(tr).find("td, th");
    if (tds.length < 2) return;
    const k = $(tds[0]).text().replace(/\s+/g, " ").trim().toLowerCase();
    const v = $(tds[1]).text().replace(/\s+/g, " ").trim();
    if (k && v && !(k in kv)) {
      kv[k] = v;
    }
  });
  return category === "cpu" ? parseCpuRows(kv) : parseGpuRows(kv);
}

export async function fetchTechCitySpec(category, name, explicitUrl = null) {
  const cat = category === "cpu" ? "cpu" : "gpu";
  const key = normKey(name);
  if (!key) return null;

  const cache = await loadCache(cat);
  if (cache[key] && cache[key].releaseYear !== undefined) {
    return cache[key];
  }

  const flightKey = `${cat}:${key}`;
  if (inFlight.has(flightKey)) {
    return inFlight.get(flightKey);
  }

  const task = (async () => {
    try {
      const resolved = await resolvePageHtml(cat, name, explicitUrl);
      if (!resolved) return null;
      const specs = parseSpecHtml(cat, resolved.html);
      const entry = {
        ...specs,
        tcUrl: resolved.url,
        fetchedAt: new Date().toISOString()
      };
      cache[key] = entry;
      await saveCache(cat);
      return entry;
    } catch {
      return null;
    } finally {
      inFlight.delete(flightKey);
    }
  })();

  inFlight.set(flightKey, task);
  return task;
}

export async function fetchTechCitySpecsBatch(category, items = []) {
  const cat = category === "cpu" ? "cpu" : "gpu";
  const results = {};
  const queue = [...items];
  const CONCURRENCY = 4;

  async function worker() {
    while (queue.length) {
      const item = queue.shift();
      const name = typeof item === "string" ? item : item?.name;
      const url = typeof item === "object" ? item?.url : null;
      if (!name) continue;
      const spec = await fetchTechCitySpec(cat, name, url);
      if (spec) results[name] = spec;
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length || 1) }, worker));
  return results;
}
