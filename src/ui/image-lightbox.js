(function (App) {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const galleryCache = new Map();

  let currentImages = [];
  let currentIndex = 0;
  let activeUrl = null;

  function resolveUrl(raw, baseUrl) {
    const s = String(raw || "").trim();
    if (!s || /^data:image\/svg/i.test(s) || /src_holder|placeholder|logo|icon|banner/i.test(s)) return null;
    try {
      return new URL(s, baseUrl).href;
    } catch {
      return null;
    }
  }

  function dedupeKey(url) {
    return url
      .replace(/-\d+x\d+(?=\.[a-z0-9]+(?:\?|$))/i, "")
      .replace(/\/thumbnail\//i, "/");
  }

  function addUniqueImage(list, seen, candidate, baseUrl) {
    const abs = resolveUrl(candidate, baseUrl);
    if (!abs || !/\.(?:jpe?g|png|webp|gif|avif)(?:\?|$)/i.test(abs)) return;
    const key = dedupeKey(abs);
    if (seen.has(key)) {
      // Prefer non-thumbnail / larger URL over smaller cached thumbnail
      const idx = list.findIndex((u) => dedupeKey(u) === key);
      if (idx >= 0 && /-\d+x\d+\./i.test(list[idx]) && !/-\d+x\d+\./i.test(abs)) {
        list[idx] = abs;
      }
      return;
    }
    seen.add(key);
    list.push(abs);
  }

  function extractGalleryFromHtml(html, baseUrl, initialImg) {
    const out = [];
    const seen = new Set();
    if (initialImg) addUniqueImage(out, seen, initialImg, baseUrl);

    const doc = new DOMParser().parseFromString(html, "text/html");

    // 1. OpenCart UniShop2 (Ezber, Pixel) — strictly scoped to main product gallery
    const uniImgs = doc.querySelectorAll(".product-page__image-main-img, .product-page__image-addit-img");
    for (const el of uniImgs) {
      const cand = el.getAttribute("data-full") || el.getAttribute("data-thumb") || el.getAttribute("src");
      addUniqueImage(out, seen, cand, baseUrl);
    }

    // 2. OpenCart FrameTheme (Restart) — strictly scoped to .product-gallery
    const restartEls = doc.querySelectorAll(".product-gallery a[href], .product-gallery img");
    for (const el of restartEls) {
      const cand = el.getAttribute("href") || el.getAttribute("data-src") || el.getAttribute("src");
      addUniqueImage(out, seen, cand, baseUrl);
    }

    // 3. TMCars — strictly scoped to the product's own RSC "images":[...] array
    const rscImagesMatch = html.match(/\\"images\\":\[([^\]]+)\]/);
    if (rscImagesMatch) {
      const rawArr = rscImagesMatch[1].replace(/\\"/g, '"').replace(/\\\//g, "/");
      for (const m of rawArr.matchAll(/https?:\/\/[^"'\s,]+\.(?:webp|jpe?g|png|avif)/gi)) {
        addUniqueImage(out, seen, m[0], baseUrl);
      }
    }

    return out;
  }

  function renderLightbox() {
    const mainImg = $("lightboxMainImg");
    const counter = $("lightboxCounter");
    const thumbs = $("lightboxThumbs");
    const prev = $("btnLightboxPrev");
    const next = $("btnLightboxNext");
    if (!mainImg || !currentImages.length) return;

    currentIndex = Math.max(0, Math.min(currentIndex, currentImages.length - 1));
    mainImg.src = currentImages[currentIndex];
    if (counter) counter.textContent = `${currentIndex + 1} / ${currentImages.length}`;
    if (prev) prev.disabled = currentImages.length <= 1;
    if (next) next.disabled = currentImages.length <= 1;

    if (thumbs) {
      thumbs.innerHTML = currentImages.length > 1
        ? currentImages.map((u, idx) => `
            <button type="button" class="lightbox-thumb-btn ${idx === currentIndex ? "active" : ""}" data-idx="${idx}">
              <img src="${u.replace(/"/g, "&quot;")}" alt="" referrerpolicy="no-referrer" />
            </button>`).join("")
        : "";
      thumbs.querySelectorAll(".lightbox-thumb-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          currentIndex = Number(btn.dataset.idx);
          renderLightbox();
        });
      });
    }
  }

  async function fetchProductGallery(item) {
    const statusEl = $("lightboxStatus");
    if (Array.isArray(item?.images) && item.images.length > 1) {
      currentImages = [...item.images];
      renderLightbox();
      if (statusEl) statusEl.textContent = "";
      return;
    }
    if (!item?.url || !/^https?:\/\//i.test(item.url)) return;
    if (galleryCache.has(item.url)) {
      currentImages = [...galleryCache.get(item.url)];
      renderLightbox();
      if (statusEl) statusEl.textContent = "";
      return;
    }

    if (statusEl) statusEl.textContent = "Checking for additional product images…";
    try {
      const proxyBase = $("corsProxy")?.value || `${location.origin}/api/proxy?url=`;
      const target = proxyBase ? `${proxyBase}${encodeURIComponent(item.url)}` : item.url;
      const res = await fetch(target, { signal: AbortSignal.timeout(12000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      const gallery = extractGalleryFromHtml(html, item.url, item.image);
      galleryCache.set(item.url, gallery);
      if (activeUrl === item.url && gallery.length) {
        currentImages = [...gallery];
        renderLightbox();
      }
    } catch {
      // Keep initial image silently
    } finally {
      if (statusEl && activeUrl === item.url) statusEl.textContent = "";
    }
  }

  function openImageLightbox(item) {
    const modal = $("imageLightboxModal");
    const titleEl = $("lightboxTitle");
    const statusEl = $("lightboxStatus");
    if (!modal || !item?.image) return;

    activeUrl = item.url || null;
    currentImages = [item.image];
    currentIndex = 0;
    if (titleEl) titleEl.textContent = item.canonicalName || item.title || "Product Image";
    if (statusEl) statusEl.textContent = "";

    renderLightbox();
    modal.classList.add("open");
    fetchProductGallery(item);
  }

  function closeLightbox() {
    $("imageLightboxModal")?.classList.remove("open");
    activeUrl = null;
  }

  document.addEventListener("DOMContentLoaded", () => {
    const modal = $("imageLightboxModal");
    $("btnCloseLightbox")?.addEventListener("click", closeLightbox);
    modal?.addEventListener("click", (e) => {
      if (e.target === modal) closeLightbox();
    });
    $("btnLightboxPrev")?.addEventListener("click", () => {
      if (currentImages.length <= 1) return;
      currentIndex = (currentIndex - 1 + currentImages.length) % currentImages.length;
      renderLightbox();
    });
    $("btnLightboxNext")?.addEventListener("click", () => {
      if (currentImages.length <= 1) return;
      currentIndex = (currentIndex + 1) % currentImages.length;
      renderLightbox();
    });
    document.addEventListener("keydown", (e) => {
      if (!modal?.classList.contains("open")) return;
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowLeft") $("btnLightboxPrev")?.click();
      else if (e.key === "ArrowRight") $("btnLightboxNext")?.click();
    });
  });

  App.openImageLightbox = openImageLightbox;
})((window.App = window.App || {}));
