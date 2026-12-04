#!/usr/bin/env python3
"""
PC Components Ranker — Python Server & Relay (Windows / Linux / Android Pydroid 3)
Zero external dependencies (Python 3 standard library only).
"""

import gzip
import html as html_lib
import json
import mimetypes
import os
import re
import shutil
import ssl
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from datetime import datetime, timezone
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PORT = int(os.environ.get("PORT") or 8787)
GEEKBENCH_URL = "https://browser.geekbench.com/processor-benchmarks"
GEEKBENCH_CACHE_PATH = ROOT / ".cache" / "geekbench_cpu.json"
_gb_lock = threading.Lock()
_gb_memory_cache = None

MIME_MAP = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".ico": "image/x-icon",
}


def is_android():
    return (
        "ANDROID_ROOT" in os.environ
        or "ANDROID_DATA" in os.environ
        or "PYDROID" in os.environ
        or Path("/system/build.prop").exists()
    )


def open_android_intent(url: str) -> bool:
    """
    Attempt to open the local app URL on Android (Pydroid 3 / Termux)
    using an Android VIEW / WebView intent, falling back cleanly.
    """
    # 1. Try pyjnius (often available in Pydroid 3) -> native Android Intent
    try:
        from jnius import autoclass  # type: ignore

        Intent = autoclass("android.content.Intent")
        Uri = autoclass("android.net.Uri")
        PythonActivity = autoclass("org.kivy.android.PythonActivity")
        intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        PythonActivity.mActivity.startActivity(intent)
        return True
    except Exception:
        pass

    # 2. Try Android Activity Manager CLI (`am start`)
    am_bin = shutil.which("am") or ("/system/bin/am" if Path("/system/bin/am").exists() else None)
    if am_bin:
        for extra in (
            ["--user", "0"],
            [],
        ):
            try:
                res = subprocess.run(
                    [am_bin, "start", *extra, "-a", "android.intent.action.VIEW", "-d", url],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=4,
                )
                if res.returncode == 0:
                    return True
            except Exception:
                pass

    # 3. Try termux-open-url if running under Termux
    if shutil.which("termux-open-url"):
        try:
            subprocess.Popen(["termux-open-url", url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return True
        except Exception:
            pass

    return False


def open_client(url: str):
    time.sleep(0.5)
    if is_android():
        if open_android_intent(url):
            return
    try:
        webbrowser.open(url)
    except Exception:
        print(f"Open manually in browser/WebView: {url}")


def _gb_load_cache():
    global _gb_memory_cache
    if _gb_memory_cache:
        return _gb_memory_cache
    if GEEKBENCH_CACHE_PATH.is_file():
        try:
            parsed = json.loads(GEEKBENCH_CACHE_PATH.read_text("utf-8"))
            if parsed.get("savedAt") and parsed.get("result", {}).get("data"):
                _gb_memory_cache = parsed
                return parsed
        except Exception:
            pass
    return None


def _gb_save_cache(entry: dict):
    global _gb_memory_cache
    _gb_memory_cache = entry
    try:
        GEEKBENCH_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        GEEKBENCH_CACHE_PATH.write_text(json.dumps(entry), "utf-8")
    except Exception as e:
        print(f"[Geekbench] Failed to write disk cache: {e}")


def _gb_clear_cache():
    global _gb_memory_cache
    _gb_memory_cache = None
    try:
        GEEKBENCH_CACHE_PATH.unlink(missing_ok=True)
    except Exception:
        pass


class _GeekbenchTableParser(HTMLParser):
    """Lightweight stdlib parser for Geekbench Single-Core and Multi-Core HTML tables."""

    def __init__(self):
        super().__init__()
        self.tables = []
        self._in_table = False
        self._in_tr = False
        self._in_td = False
        self._current_table = []
        self._current_row = []
        self._current_cell = []

    def handle_starttag(self, tag, attrs):
        t = tag.lower()
        if t == "table":
            self._in_table = True
            self._current_table = []
        elif self._in_table and t == "tr":
            self._in_tr = True
            self._current_row = []
        elif self._in_tr and t == "td":
            self._in_td = True
            self._current_cell = []

    def handle_endtag(self, tag):
        t = tag.lower()
        if t == "td" and self._in_td:
            self._in_td = False
            text = re.sub(r"\s+", " ", html_lib.unescape("".join(self._current_cell))).strip()
            self._current_row.append(text)
        elif t == "tr" and self._in_tr:
            self._in_tr = False
            if len(self._current_row) >= 2:
                self._current_table.append(self._current_row)
        elif t == "table" and self._in_table:
            self._in_table = False
            if self._current_table:
                self.tables.append(self._current_table)

    def handle_data(self, data):
        if self._in_td:
            self._current_cell.append(data)


def _gb_parse_int(val: str):
    cleaned = re.sub(r"[^\d]", "", str(val or ""))
    if not cleaned:
        return None
    n = int(cleaned)
    return n if n > 0 else None


def _gb_detect_manufacturer(name: str) -> str:
    low = name.strip().lower()
    for prefix, brand in (
        ("amd ", "AMD"),
        ("intel ", "Intel"),
        ("apple ", "Apple"),
        ("qualcomm ", "Qualcomm"),
        ("snapdragon ", "Qualcomm"),
        ("microsoft ", "Microsoft"),
        ("mediatek ", "MediaTek"),
        ("samsung ", "Samsung"),
    ):
        if low.startswith(prefix):
            return brand
    return "Unknown"


def _gb_parse_label(value: str) -> dict:
    full_name = re.sub(r"\s+", " ", str(value)).strip()
    m = re.match(r"^(.*?)\s+(\d+(?:\.\d+)?)\s*GHz\s+\((\d+)\s+cores?\)$", full_name, re.I)
    if not m:
        return {"name": full_name, "fullName": full_name, "clockGhz": None, "cores": None}
    return {
        "name": m.group(1).strip(),
        "fullName": full_name,
        "clockGhz": float(m.group(2)),
        "cores": int(m.group(3)),
    }


def _gb_parse_html(raw_html: str, fetched_at: str) -> list:
    parser = _GeekbenchTableParser()
    parser.feed(raw_html)
    parsed_tables = []
    for tbl in parser.tables:
        rows = []
        for cells in tbl:
            label = cells[0]
            score = _gb_parse_int(cells[1])
            if label and score is not None:
                rows.append((label, score))
        if rows:
            parsed_tables.append(rows)

    if len(parsed_tables) < 2 or len(parsed_tables[0]) < 100 or len(parsed_tables[1]) < 100:
        raise ValueError("Failed to parse Geekbench Single-Core / Multi-Core tables.")

    proc_map = {}
    for label, score in parsed_tables[0]:
        key = re.sub(r"\s+", " ", unicodedata.normalize("NFKC", label)).strip().lower()
        proc_map[key] = {"processorLabel": label, "singleCoreScore": score, "multiCoreScore": None}
    for label, score in parsed_tables[1]:
        key = re.sub(r"\s+", " ", unicodedata.normalize("NFKC", label)).strip().lower()
        if key in proc_map:
            proc_map[key]["multiCoreScore"] = score
        else:
            proc_map[key] = {"processorLabel": label, "singleCoreScore": None, "multiCoreScore": score}

    out = []
    for rec in proc_map.values():
        det = _gb_parse_label(rec["processorLabel"])
        slug = re.sub(r"^-+|-+$", "", re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", det["fullName"]).lower().replace("'", "").replace("’", "")))
        out.append({
            "id": slug,
            "name": det["name"],
            "fullName": det["fullName"],
            "manufacturer": _gb_detect_manufacturer(det["name"]),
            "clockGhz": det["clockGhz"],
            "cores": det["cores"],
            "singleCoreScore": rec["singleCoreScore"],
            "multiCoreScore": rec["multiCoreScore"],
            "benchmark": "Geekbench",
            "version": 7,
            "source": "geekbench",
            "sourceUrl": GEEKBENCH_URL,
            "fetchedAt": fetched_at,
        })
    out.sort(key=lambda r: (r["singleCoreScore"] or 0, r["multiCoreScore"] or 0), reverse=True)
    return out


def fetch_geekbench_processors(force_refresh: bool = False) -> dict:
    with _gb_lock:
        if not force_refresh:
            cached = _gb_load_cache()
            if cached:
                age_sec = max(0, int((time.time() * 1000 - cached["savedAt"]) / 1000))
                res = dict(cached["result"])
                res["meta"] = {**res.get("meta", {}), "cached": True, "cacheAgeSeconds": age_sec}
                return res

        # 1. Try direct HTTP fetch
        req = urllib.request.Request(
            GEEKBENCH_URL,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "en-US,en;q=0.9",
                "Accept-Encoding": "gzip",
            },
        )
        try:
            ctx = ssl.create_default_context()
            resp = urllib.request.urlopen(req, timeout=25, context=ctx)
            with resp:
                raw = resp.read()
                if resp.headers.get("Content-Encoding") == "gzip":
                    raw = gzip.decompress(raw)
                html_text = raw.decode("utf-8", errors="replace")
            fetched_at = datetime.now(timezone.utc).isoformat()
            processors = _gb_parse_html(html_text, fetched_at)
            result = {
                "data": processors,
                "meta": {
                    "source": "geekbench",
                    "benchmark": "Geekbench",
                    "version": 7,
                    "count": len(processors),
                    "cached": False,
                    "cacheAgeSeconds": 0,
                    "fetchedAt": fetched_at,
                    "sourceUrl": GEEKBENCH_URL,
                },
                "errors": [],
            }
            _gb_save_cache({"savedAt": int(time.time() * 1000), "result": result})
            return result
        except urllib.error.HTTPError as e:
            if e.code != 403:
                raise RuntimeError(f"Geekbench returned HTTP {e.code}") from e
        except Exception:
            pass

        # 2. Fallback to Node geekbench.js (Playwright Chromium) if available
        node_bin = shutil.which("node")
        if node_bin and (ROOT / "node_modules").is_dir():
            proc = subprocess.run(
                [
                    node_bin,
                    "-e",
                    "import('./src/bridges/benchmarks/cpu/geekbench.js')"
                    ".then(m => m.fetchGeekbenchProcessors({ forceRefresh: true }))"
                    ".then(r => process.stdout.write(JSON.stringify(r)))",
                ],
                cwd=str(ROOT),
                capture_output=True,
                text=True,
                timeout=60,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                result = json.loads(proc.stdout)
                _gb_save_cache({"savedAt": int(time.time() * 1000), "result": result})
                return result
            raise RuntimeError(proc.stderr.strip() or "Geekbench Node/Playwright fallback failed")

        raise RuntimeError("Geekbench returned HTTP 403 and Node/Playwright fallback is unavailable")


_specs_lock = threading.Lock()
_specs_mem_cache = {"cpu": None, "gpu": None, "mb": None}


def _specs_cache_path(category: str) -> Path:
    if category == "cpu":
        return ROOT / ".cache" / "specs_cpu.json"
    if category == "mb":
        return ROOT / ".cache" / "specs_mb.json"
    return ROOT / ".cache" / "specs_gpu.json"


def _specs_load_cache(category: str) -> dict:
    if _specs_mem_cache[category] is not None:
        return _specs_mem_cache[category]
    p = _specs_cache_path(category)
    if p.is_file():
        try:
            data = json.loads(p.read_text("utf-8"))
            if isinstance(data, dict):
                _specs_mem_cache[category] = data
                return data
        except Exception:
            pass
    _specs_mem_cache[category] = {}
    return _specs_mem_cache[category]


def _specs_save_cache(category: str):
    try:
        p = _specs_cache_path(category)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(_specs_mem_cache[category] or {}), "utf-8")
    except Exception:
        pass


class _TcKvTableParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.kv = {}
        self.links = []
        self._in_tr = False
        self._in_cell = False
        self._cells = []
        self._cur = []

    def handle_starttag(self, tag, attrs):
        t = tag.lower()
        if t == "a":
            for k, v in attrs:
                if k == "href" and v:
                    self.links.append(v)
        elif t == "tr":
            self._in_tr = True
            self._cells = []
        elif self._in_tr and t in ("td", "th"):
            self._in_cell = True
            self._cur = []

    def handle_endtag(self, tag):
        t = tag.lower()
        if t in ("td", "th") and self._in_cell:
            self._in_cell = False
            self._cells.append(re.sub(r"\s+", " ", html_lib.unescape("".join(self._cur))).strip())
        elif t == "tr" and self._in_tr:
            self._in_tr = False
            if len(self._cells) >= 2:
                k, v = self._cells[0].lower(), self._cells[1]
                if k and v and k not in self.kv:
                    self.kv[k] = v

    def handle_data(self, data):
        if self._in_cell:
            self._cur.append(data)


def _tc_first_num(val: str):
    m = re.search(r"(\d+(?:\.\d+)?)", str(val or "").replace(",", ""))
    return float(m.group(1)) if m else None


def _tc_release_year(val: str):
    m = re.search(r"\b(19\d{2}|20\d{2})\b", str(val or ""))
    return int(m.group(1)) if m else None


def _tc_fetch_html(url: str) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Accept-Encoding": "gzip",
        },
    )
    try:
        ctx = ssl.create_default_context()
        resp = urllib.request.urlopen(req, timeout=20, context=ctx)
        with resp:
            raw = resp.read()
            if resp.headers.get("Content-Encoding") == "gzip":
                raw = gzip.decompress(raw)
            return raw.decode("utf-8", errors="replace")
    except Exception:
        return ""


def _mb_tokenize(s: str):
    return [t for t in re.split(r"[^a-z0-9]+", str(s or "").lower()) if len(t) >= 2]


def _mb_score(q_tokens, cand_text: str) -> float:
    c_tokens = _mb_tokenize(cand_text)
    if not c_tokens or not q_tokens:
        return 0.0
    hits = 0
    for qt in q_tokens:
        if qt in c_tokens:
            hits += 2
        elif any(qt in ct or ct in qt for ct in c_tokens):
            hits += 1
    return hits - max(0, len(c_tokens) - len(q_tokens)) * 0.15


def _mb_search_queries(name: str):
    cleaned = re.sub(r"^(?:материнская\s+плата|мат\.?\s*плата|мп|motherboard|mainboard|anakart)\s+", "", str(name or ""), flags=re.I)
    cleaned = re.sub(r"\([^)]*\)", " ", cleaned)
    cleaned = re.sub(r"\b(?:rev\.?\s*\d+(?:\.\d+)?|v\d+(?:\.\d+)?|retail|oem|box)\b", " ", cleaned, flags=re.I)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    queries = [cleaned] if cleaned else []
    without_brand = re.sub(r"^(?:asus|msi|gigabyte|asrock|biostar|maxsun|colorful|evga|nzxt|supermicro)\s+", "", cleaned, flags=re.I).strip()
    if without_brand and without_brand not in queries:
        queries.append(without_brand)
    tokens = without_brand.split()
    if len(tokens) > 2:
        short_q = " ".join(tokens[:2])
        if short_q and short_q not in queries:
            queries.append(short_q)
    return queries


def fetch_mbdb_spec(name: str, explicit_url: str = None):
    key = re.sub(r"\s+", " ", str(name or "")).strip().lower()
    if not key:
        return None
    with _specs_lock:
        cache = _specs_load_cache("mb")
        if key in cache and cache[key].get("fetchedAt"):
            return cache[key]

    resolved_url, raw_html = None, ""
    if explicit_url and re.match(r"^https://motherboarddb\.com/motherboards/\d+/", explicit_url, re.I):
        h = _tc_fetch_html(explicit_url)
        if "<table" in h:
            resolved_url, raw_html = explicit_url, h

    if not raw_html:
        queries = _mb_search_queries(name)
        q_tokens = _mb_tokenize(queries[0] if queries else name)
        for q in queries:
            sh = _tc_fetch_html(f"https://motherboarddb.com/motherboards/ajax/table/?search={urllib.parse.quote(q)}")
            if not sh:
                continue
            matches = re.findall(r'<a[^>]+href="(/motherboards/\d+/[^"]+)"[^>]*>([^<]+)</a>', sh, re.I)
            cands = []
            for href, text in matches:
                txt = re.sub(r"\s+", " ", html.unescape(text)).strip()
                if txt:
                    cands.append((_mb_score(q_tokens, txt), href))
            if cands:
                cands.sort(key=lambda x: x[0], reverse=True)
                if cands[0][0] > 0:
                    u = f"https://motherboarddb.com{cands[0][1]}"
                    dh = _tc_fetch_html(u)
                    if "<table" in dh:
                        resolved_url, raw_html = u, dh
                        break

    if not raw_html:
        miss = {"found": False, "fetchedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
        with _specs_lock:
            cache = _specs_load_cache("mb")
            cache[key] = miss
            _specs_save_cache("mb")
        return miss

    parser = _TcKvTableParser()
    parser.feed(raw_html)
    kv = parser.kv
    socket_raw = re.sub(r"^\d+x\s*", "", kv.get("socket(s)") or kv.get("socket") or "", flags=re.I).strip()
    socket = re.sub(r"\s+", "", socket_raw.upper()) or None
    chipset = re.sub(r"^(?:AMD|Intel)\s+", "", kv.get("chipset") or "", flags=re.I).strip() or None
    ff_raw = kv.get("form factor") or ""
    ff = None
    if re.search(r"e-?atx", ff_raw, re.I):
        ff = "E-ATX"
    elif re.search(r"mini-?itx", ff_raw, re.I):
        ff = "Mini-ITX"
    elif re.search(r"micro-?atx", ff_raw, re.I):
        ff = "mATX"
    elif re.search(r"\batx\b", ff_raw, re.I):
        ff = "ATX"
    ddr_m = re.search(r"\bDDR[345]\b", kv.get("slot protocol") or "", re.I)
    ddr = ddr_m.group(0).upper() if ddr_m else None
    year_m = re.search(r"\b(19\d{2}|20\d{2})\b", kv.get("year") or "")
    ram_m = re.search(r"(\d+)", kv.get("maximum capacity") or "")
    wifi_proto = kv.get("wifi protocol") or ""
    wifi_5g = kv.get("wifi 5ghz support") or ""
    wifi = bool((wifi_proto and not re.match(r"^(no|none|-)$", wifi_proto, re.I)) or re.match(r"^yes$", wifi_5g, re.I))
    pcie5 = bool(re.search(r"pci-?e\s*5(?:\.0)?", raw_html, re.I))
    entry = {
        "found": True,
        "manufacturer": kv.get("manufacturer") or None,
        "releaseYear": int(year_m.group(1)) if year_m else None,
        "socket": socket,
        "chipset": chipset,
        "formFactor": ff,
        "ddr": ddr,
        "maxRamSpeed": kv.get("maximum speed") or None,
        "maxRamGb": int(ram_m.group(1)) if ram_m else None,
        "audioChip": kv.get("audiochip") or None,
        "wifi": wifi,
        "pcie5": pcie5,
        "mbdbUrl": resolved_url,
        "fetchedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    with _specs_lock:
        cache = _specs_load_cache("mb")
        cache[key] = entry
        _specs_save_cache("mb")
    return entry


def fetch_techcity_spec(category: str, name: str, explicit_url: str = None):
    cat = "cpu" if category == "cpu" else "gpu"
    key = re.sub(r"\s+", " ", str(name or "")).strip().lower()
    if not key:
        return None
    with _specs_lock:
        cache = _specs_load_cache(cat)
        if key in cache and "releaseYear" in cache[key]:
            return cache[key]

    candidates = []
    if explicit_url and re.match(r"^https://technical\.city/en/(cpu|video)/", explicit_url, re.I):
        candidates.append(explicit_url)
    if cat == "cpu":
        slug = re.sub(r"^(Intel|AMD)\s+", "", name.strip(), flags=re.I).replace(" ", "-")
        direct = f"https://technical.city/en/cpu/{slug}"
    else:
        slug = re.sub(r"^(NVIDIA|AMD|Intel)\s+", "", name.strip(), flags=re.I).replace(" ", "-")
        direct = f"https://technical.city/en/video/{slug}"
    if direct not in candidates:
        candidates.append(direct)

    resolved_url, raw_html = None, ""
    for u in candidates:
        h = _tc_fetch_html(u)
        if "<table" in h:
            resolved_url, raw_html = u, h
            break

    if not raw_html:
        prefix = "/en/cpu/" if cat == "cpu" else "/en/video/"
        sh = _tc_fetch_html(f"https://technical.city/en/search?q={urllib.parse.quote(name)}")
        if sh:
            sp = _TcKvTableParser()
            sp.feed(sh)
            for href in sp.links:
                if href.startswith(prefix) and not re.search(r"rating|compare|search", href, re.I):
                    u = f"https://technical.city{href}"
                    h = _tc_fetch_html(u)
                    if "<table" in h:
                        resolved_url, raw_html = u, h
                        break

    if not raw_html:
        return None

    parser = _TcKvTableParser()
    parser.feed(raw_html)
    kv = parser.kv

    if cat == "cpu":
        cores = _tc_first_num(kv.get("physical cores"))
        threads = _tc_first_num(kv.get("threads"))
        tdp = _tc_first_num(kv.get("power consumption (tdp)"))
        l3_raw = kv.get("l3 cache", "")
        l3_val = _tc_first_num(l3_raw)
        if l3_val is not None and re.search(r"\bkb\b", l3_raw, re.I):
            l3_val = round(l3_val / 1024)
        socket = re.sub(r"^(FC|Socket\s+)", "", kv.get("socket", ""), flags=re.I).strip() or None
        arch = re.sub(r"\s*\(\d{4}(?:[−-]\d{4})?\)\s*$", "", kv.get("architecture codename") or kv.get("architecture") or "").strip() or None
        mem = kv.get("supported memory types", "")
        ddr = "DDR4/5" if ("ddr5" in mem.lower() and "ddr4" in mem.lower()) else ("DDR5" if "ddr5" in mem.lower() else ("DDR4" if "ddr4" in mem.lower() else ("DDR3" if "ddr3" in mem.lower() else None)))
        pcie_raw = kv.get("pcie version", "")
        pcie = "PCIe 5.0" if "5.0" in pcie_raw else ("PCIe 4.0" if "4.0" in pcie_raw else ("PCIe 3.0" if "3.0" in pcie_raw else None))
        igpu_raw = (kv.get("integrated graphics") or kv.get("integrated gpu") or "").strip()
        igpu = bool(igpu_raw and not re.match(r"^[-–—]|^(no|none)$", igpu_raw, re.I))
        entry = {
            "cores": round(cores) if cores else None,
            "threads": round(threads) if threads else None,
            "tdp": round(tdp) if tdp else None,
            "cacheL3": round(l3_val) if l3_val else None,
            "socket": socket,
            "arch": arch,
            "ddr": ddr,
            "pcie": pcie,
            "igpu": igpu,
            "igpuNote": igpu_raw if igpu else "",
            "baseClock": kv.get("base clock speed"),
            "boostClock": kv.get("boost clock speed"),
            "releaseYear": _tc_release_year(kv.get("release date")),
            "tcUrl": resolved_url,
            "fetchedAt": datetime.now(timezone.utc).isoformat(),
        }
    else:
        arch = re.sub(r"\s*\(\d{4}(?:[−-]\d{4})?\)\s*$", "", kv.get("architecture", "")).strip() or None
        vram_gb = _tc_first_num(kv.get("maximum ram amount") or kv.get("memory size"))
        vram_type = kv.get("memory type") or None
        tdp = _tc_first_num(kv.get("power consumption (tdp)"))
        cuda = _tc_first_num(kv.get("pipelines / cuda cores") or kv.get("shading units"))
        rt_cores = _tc_first_num(kv.get("ray tracing cores"))
        dlss_raw = (kv.get("dlss") or "").strip()
        entry = {
            "arch": arch,
            "vramGb": vram_gb,
            "vramType": vram_type,
            "vramDisplay": f"{int(vram_gb) if vram_gb == int(vram_gb) else vram_gb} GB{f' {vram_type}' if vram_type else ''}" if vram_gb else None,
            "busWidth": kv.get("memory bus width"),
            "tdp": round(tdp) if tdp else None,
            "cudaCores": round(cuda) if cuda else None,
            "rtCores": round(rt_cores) if rt_cores else None,
            "hasRt": bool(rt_cores and rt_cores > 0),
            "hasDlss": bool(dlss_raw and not re.match(r"^[-–—]|^(no|none)$", dlss_raw, re.I)),
            "releaseYear": _tc_release_year(kv.get("release date")),
            "tcUrl": resolved_url,
            "fetchedAt": datetime.now(timezone.utc).isoformat(),
        }

    with _specs_lock:
        cache = _specs_load_cache(cat)
        cache[key] = entry
        _specs_save_cache(cat)
    return entry


class RelayHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        print(f"[http] {self.address_string()} - {fmt % args}")

    def _send(self, status: int, body: bytes, content_type: str = "text/plain; charset=utf-8"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, HEAD, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Requested-With, Next-Action, Accept")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _send_json(self, status: int, payload: dict):
        self._send(status, json.dumps(payload).encode("utf-8"), MIME_MAP[".json"])

    def do_OPTIONS(self):
        self._send(204, b"")

    def do_HEAD(self):
        self.do_GET()

    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/benchmarks/cpu/geekbench":
            _gb_clear_cache()
            return self._send_json(200, {"ok": True, "cleared": True})
        if parsed.path == "/api/specs":
            qs = urllib.parse.parse_qs(parsed.query)
            cat = (qs.get("category") or [None])[0]
            cats = [cat] if cat in ("cpu", "gpu", "mb") else ["cpu", "gpu", "mb"]
            with _specs_lock:
                for c in cats:
                    _specs_mem_cache[c] = {}
                    _specs_cache_path(c).unlink(missing_ok=True)
            return self._send_json(200, {"ok": True, "cleared": True})
        return self._send(404, b"Not found")

    def _handle_proxy(self, parsed, method="GET", body=None):
        qs = urllib.parse.parse_qs(parsed.query)
        target = (qs.get("url") or [""])[0]
        if not target or not target.lower().startswith(("http://", "https://")):
            return self._send_json(400, {"error": "Missing or invalid ?url="})

        req_headers = {
            "User-Agent": (
                "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36"
                if is_android()
                else "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36"
            ),
            "Accept": self.headers.get("Accept") or "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
            "Accept-Language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7",
        }
        next_action = self.headers.get("Next-Action")
        if next_action:
            req_headers["Next-Action"] = next_action
        if body is not None:
            req_headers["Content-Type"] = self.headers.get("Content-Type") or "text/plain;charset=UTF-8"

        req = urllib.request.Request(target, data=body, headers=req_headers, method=method)
        try:
            ctx = ssl.create_default_context()
            try:
                resp = urllib.request.urlopen(req, timeout=25, context=ctx)
            except ssl.SSLError:
                # Fallback for Android Pydroid environments with outdated CA bundles
                unverified = ssl._create_unverified_context()
                resp = urllib.request.urlopen(req, timeout=25, context=unverified)
            with resp:
                data = resp.read()
                ct = resp.headers.get("Content-Type") or "text/html; charset=utf-8"
                return self._send(resp.status, data, ct)
        except urllib.error.HTTPError as e:
            return self._send(e.code, e.read() or str(e).encode("utf-8"))
        except Exception as e:
            return self._send_json(502, {"error": str(e)})

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        length = int(self.headers.get("Content-Length") or 0)
        if length > 1024 * 1024:
            return self._send_json(413, {"error": "Payload too large"})
        body = self.rfile.read(length) if length > 0 else b""
        if parsed.path == "/api/specs/batch":
            try:
                payload = json.loads(body.decode("utf-8") or "{}")
                raw_cat = payload.get("category")
                cat = "cpu" if raw_cat == "cpu" else ("mb" if raw_cat == "mb" else "gpu")
                items = payload.get("items") or []
                out = {}
                for it in items:
                    nm = it if isinstance(it, str) else (it.get("name") if isinstance(it, dict) else None)
                    u = it.get("url") if isinstance(it, dict) else None
                    if nm:
                        sp = fetch_mbdb_spec(nm, u) if cat == "mb" else fetch_techcity_spec(cat, nm, u)
                        if sp:
                            out[nm] = sp
                return self._send_json(200, {"ok": True, "data": out})
            except Exception as e:
                return self._send_json(400, {"error": str(e)})
        if parsed.path != "/api/proxy":
            return self._send(404, b"Not found")
        return self._handle_proxy(parsed, method="POST", body=body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        pathname = parsed.path

        if pathname == "/api/health":
            return self._send_json(200, {"ok": True, "port": PORT, "runtime": "python"})

        if pathname == "/__shutdown__":
            self._send_json(200, {"bye": True})
            threading.Thread(target=self.server.shutdown, daemon=True).start()
            return

        if pathname == "/api/config":
            return self._send_json(200, {"relayPort": PORT})

        if pathname == "/api/specs":
            qs = urllib.parse.parse_qs(parsed.query)
            raw_cat = (qs.get("category") or [""])[0]
            cat = "cpu" if raw_cat == "cpu" else ("mb" if raw_cat == "mb" else "gpu")
            name = (qs.get("name") or [""])[0]
            url = (qs.get("url") or [None])[0]
            if not name:
                return self._send_json(400, {"error": "Missing ?name="})
            sp = fetch_mbdb_spec(name, url) if cat == "mb" else fetch_techcity_spec(cat, name, url)
            return self._send_json(200, {"ok": bool(sp), "data": sp})

        if pathname == "/api/benchmarks/cpu/geekbench":
            try:
                qs = urllib.parse.parse_qs(parsed.query)
                force_val = (qs.get("force") or qs.get("refresh") or [""])[0].lower()
                force_refresh = force_val in ("1", "true")
                result = fetch_geekbench_processors(force_refresh=force_refresh)
                return self._send_json(200, result)
            except Exception as e:
                return self._send_json(502, {"error": str(e)})

        if pathname == "/api/proxy":
            return self._handle_proxy(parsed, method="GET")

        # Static file serving (safe path check)
        rel = pathname.lstrip("/") or "index.html"
        file_path = (ROOT / rel).resolve()
        if ROOT not in file_path.parents and file_path != ROOT:
            return self._send(403, b"Forbidden")
        if not file_path.is_file():
            return self._send(404, b"Not found")

        ext = file_path.suffix.lower()
        ct = MIME_MAP.get(ext) or mimetypes.guess_type(str(file_path))[0] or "application/octet-stream"
        self._send(200, file_path.read_bytes(), ct)


def main():
    no_open = "--no-open" in sys.argv
    ThreadingHTTPServer.allow_reuse_address = True
    server = ThreadingHTTPServer(("127.0.0.1", PORT), RelayHandler)
    app_url = f"http://127.0.0.1:{PORT}"

    print(f"\nPC Components Ranker (Python) running at {app_url}")
    print("Press Ctrl+C to stop.\n")

    if not no_open:
        threading.Thread(target=open_client, args=(app_url,), daemon=True).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
