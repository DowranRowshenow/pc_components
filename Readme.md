# ⚡ PC Components Ranker

A web application that scrapes **GPU**, **CPU**, and **Motherboard** listings from local PC stores, normalizes messy product titles, pairs them with live **Technical City** and **Geekbench** benchmarks & hardware specs, and ranks listings by price-to-performance value.

---

## Features

* **Multi-Category Listings (GPUs, CPUs, Motherboards):**
  * **GPUs:** Syncs desktop GPU performance ratings from **Technical City** and ranks by `Perf / 1k TMT`.
  * **CPUs:** Syncs **Geekbench** Single-Core and Multi-Core scores (cached to disk & `localStorage`), computes the Amdahl-based Realistic Gaming Score $p = \frac{x}{(1 - f) + \frac{f}{y / x}}$ ($f = 0.65$), and ranks by `Perf / Cost`.
  * **Motherboards:** Parses socket (`AM5`, `AM4`, `LGA1851`, `LGA1700`, `LGA1200`, `LGA1151`), chipset, DDR support, form factor, Wi-Fi, and PCIe 5.0 directly from listings.
* **Live Technical City Spec & Release Year Caching:**
  * Fetches real hardware specs (cores, threads, L3 cache, socket, architecture, VRAM, TDP, release year) on demand and caches them on disk (`.cache/specs_cpu.json`, `.cache/specs_gpu.json`) and in `localStorage` so each model is fetched only once.
* **Supported Store Bridges:**
  * **Ezber**, **Pixel**, **Restart Computer**, **TMCars**, **NTS Computers**, **Gold Computers**, **Nazarly Store**, **Notebook Merkezi**, **SAB.tm**, **Ylym**, **FortunaTM**, **Akyol**, and **Sumbar Computer**.
  * Manage, enable/disable, customize URLs, and test connections via **⚙️ Settings → Proxy / Relay → Store Bridges**.
* **Side-by-Side Compare Page:**
  * Compare selected GPUs, CPUs, or Motherboards side by side (or add any model from benchmarks) with automatic best-value highlighting.
* **Product Images & Full-View Lightbox:**
  * Displays product thumbnails on cards and in the comparison table; click any image to open a full-view gallery lightbox.
* **Modern Filters & Multi-Select Dropdowns:**
  * Multi-checkbox dropdowns for Brands, Sources, Features, and Socket/Class, plus Price, Score, Release Year range inputs, and `Matched only` / `Stats matched` toggles.
* **AI Hardware Assistant & Two-Stage Title Normalizer:**
  * Fast regex/alias matching with optional **Gemini API** fallback (`gemini-flash-lite-latest`, etc.) for messy titles and a docked **AI Chat** panel with branching conversation trees and endpoint failover.
* **Light & Dark Mode + Multi-Language UI:**
  * Responsive Light/Dark theme toggle and translations for **English (`en`)**, **Russian (`ru`)**, **Turkmen (`tm`)**, and **Turkish (`tr`)**.

---

## Quick Start

### 1. Install Node Dependencies (for `server.mjs` Geekbench & Spec Scraping)
```bash
npm install
```

### 2. Run on Windows
* **Desktop App (Edge WebView):** Double-click **`launch_webview.bat`** — starts `server.mjs` silently, opens `http://localhost:8787` in Edge WebView, and stops the server on close.
* **Browser Mode:** Double-click **`launch_in_web.bat`** (or run `node server.mjs`) and open `http://localhost:8787`.

### 3. Run on Linux / macOS
Make the scripts executable once (`chmod +x launch_webview.sh launch_in_web.sh`), then run:
* **Desktop App (WebView):** `./launch_webview.sh` — starts `server.mjs` (or `server.py` fallback), opens `http://localhost:8787` in a standalone Chromium/Edge/Chrome/Brave `--app` window (falling back to the default browser if none is found), and stops the server on close.
* **Browser Mode:** `./launch_in_web.sh` — opens `http://localhost:8787` in your default browser and runs `server.mjs` (or `server.py` fallback).

### 4. Android (Pydroid 3 / Termux) or Python
Run `python server.py` (uses Python 3 standard library only, with optional Node/Playwright fallback for Geekbench).

### 5. Configure AI Endpoints (Optional)
Open **⚙️ Settings → AI Providers** to add Gemini API keys (`gemini-flash-lite-latest`, `gemini-3.5-flash-lite`, etc.), test connections, and configure automatic failover. Keys are stored locally in `localStorage`.

---

## Project Structure

```text
pc_components/
├── index.html                      # Main UI (GPUs, CPUs, Motherboards, Compare, Benchmarks, AI Chat, Modals)
├── package.json                    # Node ESM config & dependencies (cheerio, playwright)
├── server.mjs                      # Node.js static server, CORS proxy, /api/benchmarks & /api/specs
├── server.py                       # Python 3 stdlib server & relay
├── launch_webview.bat              # Silent Edge WebView desktop launcher (Windows)
├── launch_in_web.bat               # Starts server.mjs & opens default browser (Windows)
├── launch_webview.sh               # Standalone WebView desktop launcher (Linux / macOS)
├── launch_in_web.sh                # Starts server & opens default browser (Linux / macOS)
├── i18n/                           # en.json, ru.json, tm.json, tr.json
├── styles/
│   ├── main.css                    # Light/Dark themes, custom dropdowns, compare & lightbox styles
│   └── electron.css                # Desktop app cursor & selection rules
└── src/
    ├── core/
    │   ├── i18n.js                 # Translation loader + file:// fallback
    │   ├── theme.js                # Light/Dark theme manager
    │   ├── gpu-benchmarks.js       # Technical City GPU ratings & matcher
    │   ├── cpu-benchmarks.js       # Geekbench CPU ratings & Amdahl Gaming Score
    │   ├── gpu-specs.js            # Technical City GPU spec cache & filter
    │   ├── cpu-specs.js            # Technical City CPU spec cache & filter
    │   ├── mb-specs.js             # Motherboard spec parser & normalizer
    │   ├── ai-prompt-feed.js       # Batch Gemini prompt feed & failover
    │   ├── ai-chat.js              # Tree-based AI Chat state & context
    │   ├── normalizer.js           # Regex + AI normalizer & spec prefetch
    │   └── bridge-manager.js       # Multi-store bridge registry, caching & image helper
    ├── bridges/
    │   ├── benchmarks/
    │   │   ├── cpu/geekbench.js    # Geekbench scraper + Playwright 403 fallback + disk cache
    │   │   └── techcity-specs.js   # Technical City detail spec scraper + disk cache
    │   ├── ezber.js                # Ezber (OpenCart UniShop2) parser
    │   ├── pixel.js                # Pixel bridge
    │   ├── restart.js              # Restart Computer parser
    │   ├── nts.js                  # NTS Computers parser
    │   ├── gold-computers.js       # Gold Computers Nuxt API bridge
    │   ├── nazarly.js              # Nazarly Store parser
    │   ├── notebookmerkezi.js      # Notebook Merkezi (WooCommerce) parser
    │   ├── sabtm.js                # SAB.tm (WooCommerce) parser
    │   ├── ylym.js                 # Ylym (Martfury) parser
    │   ├── fortunatm.js            # FortunaTM parser
    │   ├── akyol.js                # Akyol (Shop-Script) parser
    │   ├── sumbar.js               # Sumbar Computer parser
    │   ├── tmcars.js               # TMCars RSC & detail hydrator
    │   ├── cpu-stores.js           # CPU bridge registrations
    │   └── mb-stores.js            # Motherboard bridge registrations
    ├── desktop/
    │   └── electron.js             # Desktop shortcut & context-menu guard
    └── ui/
        ├── app.js                  # App shell, tabs, Benchmarks, Settings & AI Usage
        ├── gpu-ui.js               # GPU tab controller
        ├── cpu-ui.js               # CPU tab controller
        ├── mb-ui.js                # Motherboards tab controller
        ├── compare-ui.js           # Side-by-side GPU/CPU/Motherboard comparison
        ├── listings-controller.js  # Shared filtering, sorting & card renderer
        ├── custom-select.js        # Modern single & multi-checkbox dropdowns
        ├── image-lightbox.js       # Full-view product image gallery modal
        └── chat-ui.js              # Docked AI Chat UI
```

---

## Adding a New Store Bridge

Register a new bridge with `App.bridgeManager.register(...)` (or `App.cpuBridgeManager` / `App.mbBridgeManager`) in `src/bridges/`:

```js
App.bridgeManager.register({
  id: "mystore",
  name: "My Store",
  defaultUrl: "https://example.com/gpus",
  enabled: true,
  parseHtml(html, baseUrl) {
    // Return array of { title, price, currency, url, image, source }
    return [];
  },
  getDemoData() {
    return [];
  }
});
```

Then include `<script src="src/bridges/mystore.js"></script>` in `index.html`.
