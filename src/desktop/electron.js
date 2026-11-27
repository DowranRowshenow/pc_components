/**
 * Native Desktop UI Guard (electron.js)
 * Gives the Edge WebView (--app) window an Electron-like native desktop feel:
 * disables DevTools/browser shortcuts, drag-and-drop, and non-editable context menus.
 */
(function () {
  "use strict";

  function isTypableElement(el) {
    if (!el) return false;
    if (el.isContentEditable) return true;
    if (el.tagName === "TEXTAREA") return true;
    if (el.tagName === "INPUT") {
      const type = (el.type || "text").toLowerCase();
      return ["text", "password", "search", "number", "email", "url", "tel"].includes(type);
    }
    return false;
  }

  // 1. Disable browser context menu except on inputs & selectable product text
  document.addEventListener("contextmenu", function (e) {
    const t = e.target;
    const allow = t && (
      isTypableElement(t) ||
      t.classList?.contains("selectable") ||
      t.closest?.(".selectable, .canonical, .raw, .tc-name")
    );
    if (!allow) e.preventDefault();
  }, { capture: true });

  // 2. Block browser/DevTools shortcuts & restrict stray key presses
  document.addEventListener("keydown", function (e) {
    const active = document.activeElement;
    const key = (e.key || "").toUpperCase();
    const code = e.keyCode || e.which;

    // Block F12, Ctrl+Shift+I/J/C, Ctrl+U, Ctrl+S, Ctrl+P, Ctrl+Zoom
    if (
      key === "F12" || code === 123 ||
      (e.ctrlKey && e.shiftKey && ["I", "J", "C"].includes(key)) ||
      (e.ctrlKey && ["U", "S", "P", "=", "+", "-", "0"].includes(key))
    ) {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }

    // Allow F11 fullscreen toggle
    if (key === "F11" || code === 122) {
      e.preventDefault();
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
      return false;
    }

    // Allow typing & standard clipboard shortcuts inside inputs or when copying selected text
    if (isTypableElement(active)) return;
    if (e.ctrlKey && key === "C" && window.getSelection()?.toString()) return;

    // Allow Tab / Enter / Space on interactive controls
    if (key === "TAB" || code === 9) return;
    if ((key === "ENTER" || key === " " || code === 13 || code === 32) &&
        active && ["BUTTON", "A", "INPUT", "SELECT"].includes(active.tagName)) {
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    return false;
  }, { capture: true });

  // 3. Disable Ctrl + Mouse Wheel Zoom
  document.addEventListener("wheel", function (e) {
    if (e.ctrlKey) e.preventDefault();
  }, { passive: false });

  // 4. Disable ghost image/link dragging
  document.addEventListener("dragstart", function (e) {
    e.preventDefault();
  }, false);
})();
