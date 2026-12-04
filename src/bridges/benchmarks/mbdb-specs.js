import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.resolve(__dirname, "../../../.cache");
const CACHE_FILE = path.join(CACHE_DIR, "specs_mb.json");
const BASE_URL = "https://motherboarddb.com";

let memoryCache = null;
const inFlight = new Map();

function normKey(name) {
  return String(name || "").toLowerCase().replace(/\s+/g, " ").trim();
}

async function loadCache() {
  if (memoryCache) return memoryCache;
  try {
    const raw = await fs.readFile(CACHE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      memoryCache = parsed;
      return parsed;
    }
  } catch {
    // Absent or corrupt
  }
  memoryCache = {};
  return memoryCache;
}

async function saveCache() {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(CACHE_FILE, JSON.stringify(memoryCache || {}), "utf8");
  } catch (err) {
    console.warn("[MotherboardDB Specs] Failed to save cache:", err?.message || err);
  }
}

export async function clearMbDbSpecsCache() {
  memoryCache = {};
  try {
    await fs.unlink(CACHE_FILE);
  } catch {
    // Ignore if absent
  }
}

async function fetchHtml(url, isAjax = false) {
  const headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9"
  };
  if (isAjax) headers["X-Requested-With"] = "XMLHttpRequest";
  const res = await fetch(url, {
    signal: AbortSignal.timeout(20_000),
    redirect: "follow",
    headers
  });
  if (!res.ok) return { ok: false, status: res.status, html: "" };
  return { ok: true, status: res.status, html: await res.text() };
}

function buildSearchQueries(name) {
  const cleaned = String(name || "")
    .replace(/^(?:материнская\s+плата|мат\.?\s*плата|мп|motherboard|mainboard|anakart)\s+/i, "")
    .replace(/\s*[:|•].*$/, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(?:rev\.?\s*\d+(?:\.\d+)?|v\d+(?:\.\d+)?|retail|oem|box|china|2xddr\d|ddr[345]|lga\s*\d{4}|115[015]|1200|1700|1851|am[345]\+?)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  const queries = [];
  if (cleaned) queries.push(cleaned);

  // Also try without leading brand name (MotherboardDB titles include brand, but search works well on model)
  const withoutBrand = cleaned
    .replace(/^(?:asus|msi|gigabyte|asrock|biostar|maxsun|colorful|evga|nzxt|supermicro)\s+/i, "")
    .trim();
  if (withoutBrand && withoutBrand !== cleaned) queries.push(withoutBrand);

  // Shorter core model (first 3 tokens of model without brand)
  const tokens = withoutBrand.split(/\s+/).filter(Boolean);
  if (tokens.length > 2) {
    const shortQ = tokens.slice(0, 2).join(" ");
    if (shortQ && !queries.includes(shortQ)) queries.push(shortQ);
  }
  return queries;
}

function tokenize(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

function scoreCandidate(queryTokens, candidateText) {
  const candTokens = tokenize(candidateText);
  if (!candTokens.length || !queryTokens.length) return 0;
  let hits = 0;
  for (const qt of queryTokens) {
    if (candTokens.includes(qt)) hits += 2;
    else if (candTokens.some((ct) => ct.includes(qt) || qt.includes(ct))) hits += 1;
  }
  const extraPenalty = Math.max(0, candTokens.length - queryTokens.length) * 0.15;
  return hits - extraPenalty;
}

async function resolveDetailPage(name, explicitUrl) {
  if (explicitUrl && /^https:\/\/motherboarddb\.com\/motherboards\/\d+\//i.test(explicitUrl)) {
    const res = await fetchHtml(explicitUrl);
    if (res.ok && res.html.includes("<table")) {
      return { url: explicitUrl, html: res.html };
    }
  }

  const queries = buildSearchQueries(name);
  const queryTokens = tokenize(queries[0] || name);

  for (const q of queries) {
    const searchUrl = `${BASE_URL}/motherboards/ajax/table/?search=${encodeURIComponent(q)}`;
    const res = await fetchHtml(searchUrl, true);
    if (!res.ok) continue;

    const $ = cheerio.load(res.html);
    const candidates = [];
    $("a[href]").each((_, a) => {
      const href = $(a).attr("href") || "";
      const text = $(a).text().replace(/\s+/g, " ").trim();
      if (/^\/motherboards\/\d+\//.test(href) && text) {
        candidates.push({
          href,
          text,
          score: scoreCandidate(queryTokens, text)
        });
      }
    });

    if (candidates.length) {
      candidates.sort((a, b) => b.score - a.score);
      const best = candidates[0];
      if (best.score > 0) {
        const target = `${BASE_URL}${best.href}`;
        const detail = await fetchHtml(target);
        if (detail.ok && detail.html.includes("<table")) {
          return { url: target, html: detail.html };
        }
      }
    }
  }

  return null;
}

function normalizeFormFactor(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (/e-?atx/i.test(s)) return "E-ATX";
  if (/mini-?itx/i.test(s)) return "Mini-ITX";
  if (/micro-?atx/i.test(s)) return "mATX";
  if (/\batx\b/i.test(s)) return "ATX";
  return s.replace(/\s+\d+\s*x\s*\d+\s*mm$/i, "").trim() || null;
}

function normalizeSocket(raw) {
  const s = String(raw || "").replace(/^\d+x\s*/i, "").trim();
  if (!s) return null;
  return s.toUpperCase().replace(/\s+/g, "");
}

function normalizeChipset(raw) {
  const s = String(raw || "").replace(/^(?:AMD|Intel)\s+/i, "").trim();
  return s || null;
}

function parseFirstNumber(str) {
  const m = String(str || "").replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

function parseMbDetailHtml(html) {
  const $ = cheerio.load(html);
  const kv = {};
  let m2Count = 0;
  let lanSpeed = null;
  let hasPcie5 = false;

  $("table tr").each((_, tr) => {
    const cells = $(tr)
      .find("th, td")
      .map((__, c) => $(c).text().replace(/\s+/g, " ").trim())
      .get();
    if (!cells.length) return;

    const rowText = cells.join(" ");
    if (/pci-?e\s*5(?:\.0)?/i.test(rowText)) hasPcie5 = true;

    if (cells.length === 2) {
      const k = cells[0].toLowerCase();
      const v = cells[1];
      if (k && v && !(k in kv)) kv[k] = v;
    } else if (cells.length >= 4) {
      const amtMatch = cells[0].match(/^(\d+)x$/i);
      if (amtMatch && /m-key/i.test(cells[1])) {
        m2Count += Number(amtMatch[1]);
      } else if (amtMatch && /mbit|gbit/i.test(cells[2])) {
        lanSpeed = cells[2];
      }
    }
  });

  const modelTitle = $("h1").first().text().replace(/\s+/g, " ").trim() || null;
  const year = parseFirstNumber(kv["year"]);
  const socket = normalizeSocket(kv["socket(s)"] || kv["socket"]);
  const chipset = normalizeChipset(kv["chipset"]);
  const formFactor = normalizeFormFactor(kv["form factor"]);
  const ddr = (kv["slot protocol"] || "").match(/\bDDR[345]\b/i)?.[0]?.toUpperCase() || null;
  const maxRamSpeed = kv["maximum speed"] || null;
  const maxRamGb = parseFirstNumber(kv["maximum capacity"]);
  const audioChip = kv["audiochip"] || null;

  const wifiProto = kv["wifi protocol"] || "";
  const wifi5g = kv["wifi 5ghz support"] || "";
  const wifi = Boolean(
    (wifiProto && !/^(no|none|-)$/i.test(wifiProto)) ||
    /^yes$/i.test(wifi5g)
  );

  return {
    found: true,
    modelTitle,
    manufacturer: kv["manufacturer"] || null,
    releaseYear: year ? Math.round(year) : null,
    socket,
    chipset,
    formFactor,
    ddr,
    maxRamSpeed,
    maxRamGb: maxRamGb ? Math.round(maxRamGb) : null,
    audioChip,
    lanSpeed,
    m2Count: m2Count || null,
    wifi,
    pcie5: hasPcie5
  };
}

export async function fetchMbDbSpec(name, explicitUrl = null) {
  const key = normKey(name);
  if (!key) return null;

  const cache = await loadCache();
  if (cache[key] && cache[key].fetchedAt) {
    return cache[key];
  }

  const flightKey = `mb:${key}`;
  if (inFlight.has(flightKey)) {
    return inFlight.get(flightKey);
  }

  const task = (async () => {
    try {
      const resolved = await resolveDetailPage(name, explicitUrl);
      if (!resolved) {
        const miss = { found: false, fetchedAt: new Date().toISOString() };
        cache[key] = miss;
        await saveCache();
        return miss;
      }
      const specs = parseMbDetailHtml(resolved.html);
      const entry = {
        ...specs,
        mbdbUrl: resolved.url,
        fetchedAt: new Date().toISOString()
      };
      cache[key] = entry;
      await saveCache();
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

export async function fetchMbDbSpecsBatch(items = []) {
  const results = {};
  const queue = [...items];
  const CONCURRENCY = 4;

  async function worker() {
    while (queue.length) {
      const item = queue.shift();
      const name = typeof item === "string" ? item : item?.name;
      const url = typeof item === "object" ? item?.url : null;
      if (!name) continue;
      const spec = await fetchMbDbSpec(name, url);
      if (spec) results[name] = spec;
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length || 1) }, worker));
  return results;
}
