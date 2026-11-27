(function (App) {
  "use strict";

  const STORAGE_KEY = "gpu_ranker_theme";

  function getTheme() {
    return localStorage.getItem(STORAGE_KEY) || "light";
  }

  function applyTheme(theme) {
    const valid = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", valid);
    localStorage.setItem(STORAGE_KEY, valid);
    document.dispatchEvent(new CustomEvent("theme:changed", { detail: { theme: valid } }));
  }

  function toggleTheme() {
    applyTheme(getTheme() === "light" ? "dark" : "light");
  }

  App.theme = {
    getTheme,
    applyTheme,
    toggleTheme
  };
})((window.App = window.App || {}));
