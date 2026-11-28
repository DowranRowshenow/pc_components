# ⚡ PC Components Ranker

A lightweight web application that fetches GPU listings from local PC stores (starting with **Ezber**), matches messy product titles to canonical GPU models, pairs them with **Technical City** performance scores, and ranks every listing by **Performance / Price** (`Perf / 1k TMT`).

---

## Features

* **Automated Store & Benchmark Fetching:**
  * Fetches live GPU listings from `https://ezber.com.tm/videokarty` (scoped to `.products-block .product-layout .product-thumb`, excluding non-GPU recommended carousels).
  * Syncs live desktop GPU performance ratings from `https://technical.city/en/video/rating` and links directly to each GPU's Technical City page.
* **Two-Stage Title Normalizer:**
  * Fast regex/alias matching handles human-written shorthand (e.g., `RTX5070ti`, `GTX1660s`, `RX5700XT`, `GTX1050ti`).
  * Optional **Gemini API** fallback for unmatched titles, with results cached in `localStorage`.
* **Bridge Manager:**
  * Modular scraper registry supporting **Ezber**, **TMCars**, **Pixel**, **Restart**, **NTS**, **Akyol**, and **Sumbar Computer**.
  * Enable/disable bridges, customize category URLs, and test connections per bridge.
* **Benchmarks Tab:**
  * Dedicated tab to browse, search, and filter all cached/synced Technical City GPU scores offline.
* **Client-Side Caching:**
  * Technical City scores cached for **24 hours**, store listings cached for **2 hours**, and AI title mappings cached in `localStorage` (with clear-cache controls in **Settings**).
* **Light & Dark Mode + Multi-Language UI:**
  * Responsive Light/Dark theme toggle.
  * JSON-driven translations for **English (`en`)**, **Russian (`ru`)**, **Turkmen (`tm`)**, and **Turkish (`tr`)**.

---

## Quick Start

### 1. Configure AI Endpoints (Optional)
Open **⚙️ Settings → AI Providers & Endpoints** in the app to add one or more API keys, select or fetch live Gemini models (`gemini-flash-latest`, `gemini-flash-lite-latest`, `gemini-3.5-flash`, etc.), test connections, and configure automatic failover. Keys are stored locally in your browser (`localStorage`).

### 2. Run on Windows
* **Desktop App (Edge WebView):** Double-click **`launch_webview.bat`** — starts the server silently, opens the app in Edge WebView (`http://localhost:8787`), and auto-stops the server when closed.
* **Browser Mode:** Double-click **`launch_in_web.bat`** — starts `node server.mjs` and opens `http://localhost:8787` in your default browser.

Why the local relay? Store websites like `ezber.com.tm` do not send `Access-Control-Allow-Origin` headers, so browsers block direct `fetch()` calls via CORS. `server.mjs` serves the app and provides a same-origin `/api/proxy?url=...` endpoint.

### 3. Android (Pydroid 3 / Termux) or Python
Run `python server.py` (uses Python 3 standard library only) — it starts the local relay on port `8787` and triggers an Android `VIEW` intent to open the UI.

### 4. Demo / Offline Mode
You can also open `index.html` directly in a browser and click **Load Demo Data** or inspect cached **Benchmarks** without running the server.

### 5. Build Portable Package
Run `powershell -ExecutionPolicy Bypass -File build\portable_builder.ps1` to generate `dist\PC_Components_Ranker\PC_Components_Ranker.bin` and `installer.ps1`.

---

## Project Structure

```text
PC_Components_Ranker/
├── index.html                      # Main UI (Listings, Benchmarks, AI Usage, Modals)
├── server.mjs                      # Node.js static server + CORS relay
├── server.py                       # Python 3 / Android Pydroid 3 relay + WebView intent
├── launch_webview.bat              # Silent Edge WebView desktop launcher
├── launch_in_web.bat               # Starts server.mjs & opens default web browser
├── logo.ico                        # Multi-resolution application icon
├── build/
│   ├── installer.ps1               # Installs package & creates Desktop/Start Menu shortcuts
│   ├── portable_builder.ps1        # Builds dist/PC_Components_Ranker.bin
│   └── .installer.ignore           # Files excluded from portable builds
├── scripts/
│   ├── launch_edge.ps1             # Launches Edge --app & auto-stops server on close
│   └── launch_silent.vbs           # Windowless wrapper for launch_webview.bat
├── i18n/
│   ├── en.json                     # English translations
│   ├── ru.json                     # Russian translations
│   ├── tm.json                     # Turkmen translations
│   └── tr.json                     # Turkish translations
├── styles/
│   ├── main.css                    # Light/Dark themes & responsive styles
│   └── electron.css                # Desktop app cursor & selection rules
└── src/
    ├── core/
    │   ├── i18n.js                 # JSON translation loader + file:// fallback
    │   ├── theme.js                # Light/Dark theme manager
    │   ├── gpu-benchmarks.js           # Technical City sync, caching & regex matcher
    │   ├── ai-prompt-feed.js       # Batch Gemini prompt feed & JSON parser
    │   ├── normalizer.js           # Regex + cached Gemini API normalizer
    │   └── bridge-manager.js       # Multi-store bridge registry, caching & tester
    ├── bridges/
    │   ├── ezber.js                # Ezber.com.tm GPU parser & demo data
    │   └── other-stores.js         # TMCars, Pixel, Restart, NTS, Akyol, Sumbar bridges
    ├── desktop/
    │   └── electron.js             # Native desktop shortcut & context-menu guard
    └── ui/
        └── app.js                  # Main UI controller & renderer
```

---

## Adding a New Store Bridge

Register a new bridge with `App.bridgeManager.register(...)` in `src/bridges/`:

```js
App.bridgeManager.register({
  id: "mystore",
  name: "My Store",
  defaultUrl: "https://example.com/gpus",
  enabled: true,
  parseHtml(html, baseUrl) {
    // Return array of { title, price, currency, url, source }
    return [];
  },
  getDemoData() {
    return [];
  }
});
```

Then include the `<script src="src/bridges/mystore.js"></script>` tag in `index.html`.
