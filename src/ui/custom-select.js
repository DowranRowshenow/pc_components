(function (App) {
  "use strict";

  let openMenu = null;

  function closeAllMenus(except = null) {
    document.querySelectorAll(".cselect.open").forEach((el) => {
      if (el !== except) el.classList.remove("open");
    });
    if (!except) openMenu = null;
  }

  document.addEventListener("click", (e) => {
    if (openMenu && !openMenu.contains(e.target)) {
      closeAllMenus();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAllMenus();
  });

  /**
   * Enhance a native <select> into a modern custom dropdown while keeping
   * the underlying <select>.value and "change" events intact.
   */
  function enhanceSelect(select) {
    if (!select || select.dataset.cselectBound === "1") return;
    if (select.dataset.multiSelect) {
      enhanceMultiSelect(select, select.dataset.multiSelect);
      return;
    }
    select.dataset.cselectBound = "1";

    const wrap = document.createElement("div");
    wrap.className = "cselect";
    if (select.classList.contains("select-pill")) wrap.classList.add("cselect-pill");
    if (select.classList.contains("chat-session-select") || select.classList.contains("chat-ep-select")) {
      wrap.classList.add("cselect-compact");
    }

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "cselect-trigger";
    trigger.setAttribute("aria-haspopup", "listbox");

    const labelSpan = document.createElement("span");
    labelSpan.className = "cselect-label";
    trigger.appendChild(labelSpan);

    const menu = document.createElement("div");
    menu.className = "cselect-menu";
    menu.setAttribute("role", "listbox");

    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    wrap.appendChild(trigger);
    wrap.appendChild(menu);
    select.classList.add("cselect-native");

    function syncFromSelect() {
      const selectedOpt = select.options[select.selectedIndex] || select.options[0];
      labelSpan.textContent = selectedOpt ? selectedOpt.textContent.trim() : "";

      menu.innerHTML = "";
      Array.from(select.options).forEach((opt, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cselect-opt" + (idx === select.selectedIndex ? " active" : "");
        btn.textContent = opt.textContent.trim();
        btn.disabled = opt.disabled;
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (select.selectedIndex !== idx) {
            select.selectedIndex = idx;
            select.dispatchEvent(new Event("change", { bubbles: true }));
            select.dispatchEvent(new Event("input", { bubbles: true }));
          }
          syncFromSelect();
          closeAllMenus();
        });
        menu.appendChild(btn);
      });
    }

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = !wrap.classList.contains("open");
      closeAllMenus(willOpen ? wrap : null);
      if (willOpen) {
        syncFromSelect();
        wrap.classList.add("open");
        openMenu = wrap;
      }
    });

    select.addEventListener("change", syncFromSelect);
    const obs = new MutationObserver(syncFromSelect);
    obs.observe(select, { childList: true, subtree: true, characterData: true });
    document.addEventListener("i18n:changed", () => setTimeout(syncFromSelect, 0));

    syncFromSelect();
  }

  function enhanceMultiSelect(select, mode = "exclude") {
    select.dataset.cselectBound = "1";
    const selected = new Set();

    const wrap = document.createElement("div");
    wrap.className = "cselect";

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "cselect-trigger";
    trigger.setAttribute("aria-haspopup", "true");

    const labelSpan = document.createElement("span");
    labelSpan.className = "cselect-label";
    trigger.appendChild(labelSpan);

    const menu = document.createElement("div");
    menu.className = "cselect-menu cselect-menu-checks";

    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    wrap.appendChild(trigger);
    wrap.appendChild(menu);
    select.classList.add("cselect-native");

    function getRealOptions() {
      return Array.from(select.options)
        .filter((o) => o.value && o.value !== "all")
        .map((o) => ({ value: o.value, label: o.textContent.trim(), defaultSelected: o.hasAttribute("selected") }));
    }

    function getAllLabel() {
      const allOpt = Array.from(select.options).find((o) => o.value === "all");
      return allOpt ? allOpt.textContent.trim() : "All";
    }

    let initialized = false;
    function syncOptions() {
      const opts = getRealOptions();
      if (!initialized && opts.length) {
        if (mode === "exclude") {
          opts.forEach((o) => selected.add(o.value));
        } else {
          opts.filter((o) => o.defaultSelected).forEach((o) => selected.add(o.value));
        }
        initialized = true;
      }

      const allText = getAllLabel();
      if (mode === "exclude") {
        labelSpan.textContent = selected.size === opts.length
          ? allText
          : selected.size === 0
            ? "0 Selected"
            : opts.filter((o) => selected.has(o.value)).map((o) => o.label).join(", ");
      } else {
        labelSpan.textContent = selected.size === 0
          ? allText
          : selected.size === opts.length && opts.length <= 2
            ? allText
            : selected.size === 1
              ? (opts.find((o) => selected.has(o.value))?.label || "1 Selected")
              : `${selected.size} Selected`;
      }

      select._selectedSet = selected;
      select._multiMode = mode;

      menu.innerHTML = "";
      opts.forEach((opt) => {
        const lbl = document.createElement("label");
        lbl.className = "cselect-chk-opt";
        const chk = document.createElement("input");
        chk.type = "checkbox";
        chk.value = opt.value;
        chk.checked = selected.has(opt.value);
        chk.addEventListener("change", () => {
          if (chk.checked) selected.add(opt.value);
          else selected.delete(opt.value);
          syncLabelsOnly();
          select.dispatchEvent(new Event("change", { bubbles: true }));
        });
        const span = document.createElement("span");
        span.textContent = opt.label;
        lbl.appendChild(chk);
        lbl.appendChild(span);
        menu.appendChild(lbl);
      });
    }

    function syncLabelsOnly() {
      const opts = getRealOptions();
      const allText = getAllLabel();
      if (mode === "exclude") {
        labelSpan.textContent = selected.size === opts.length
          ? allText
          : selected.size === 0
            ? "0 Selected"
            : opts.filter((o) => selected.has(o.value)).map((o) => o.label).join(", ");
      } else {
        labelSpan.textContent = selected.size === 0
          ? allText
          : selected.size === opts.length && opts.length <= 2
            ? allText
            : selected.size === 1
              ? (opts.find((o) => selected.has(o.value))?.label || "1 Selected")
              : `${selected.size} Selected`;
      }
    }

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = !wrap.classList.contains("open");
      closeAllMenus(willOpen ? wrap : null);
      if (willOpen) {
        syncOptions();
        wrap.classList.add("open");
        openMenu = wrap;
      }
    });

    document.addEventListener("i18n:changed", () => setTimeout(syncOptions, 0));
    syncOptions();
  }

  function enhanceAllSelects(root = document) {
    root.querySelectorAll("select:not([data-no-cselect])").forEach(enhanceSelect);
  }

  /**
   * Render a modern multi-select checkbox dropdown inside a container element.
   */
  function renderMultiCheckboxSelect(container, { options = [], uncheckedSet, allLabel = "All Sources", onChange }) {
    if (!container) return;
    if (!options.length) {
      container.innerHTML = "";
      return;
    }

    const activeCount = options.filter((o) => !uncheckedSet.has(o)).length;
    const summaryText = activeCount === options.length
      ? `${allLabel} (${options.length})`
      : activeCount === 0
        ? "0 Sources"
        : `${activeCount} / ${options.length} Sources`;

    const wasOpen = container.querySelector(".cselect")?.classList.contains("open");

    container.innerHTML = `
      <div class="cselect ${wasOpen ? "open" : ""}">
        <button type="button" class="cselect-trigger" aria-haspopup="true">
          <span class="cselect-label">${summaryText}</span>
        </button>
        <div class="cselect-menu cselect-menu-checks">
          ${options.map((opt) => `
            <label class="cselect-chk-opt">
              <input type="checkbox" value="${String(opt).replace(/"/g, "&quot;")}" ${!uncheckedSet.has(opt) ? "checked" : ""} />
              <span>${String(opt).replace(/</g, "&lt;")}</span>
            </label>`).join("")}
        </div>
      </div>`;

    const wrap = container.querySelector(".cselect");
    const trigger = container.querySelector(".cselect-trigger");
    const labelEl = container.querySelector(".cselect-label");
    if (wasOpen) openMenu = wrap;

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = !wrap.classList.contains("open");
      closeAllMenus(willOpen ? wrap : null);
      if (willOpen) {
        wrap.classList.add("open");
        openMenu = wrap;
      }
    });

    container.querySelectorAll("input[type='checkbox']").forEach((chk) => {
      chk.addEventListener("change", () => {
        if (chk.checked) uncheckedSet.delete(chk.value);
        else uncheckedSet.add(chk.value);
        const cnt = options.filter((o) => !uncheckedSet.has(o)).length;
        labelEl.textContent = cnt === options.length
          ? `${allLabel} (${options.length})`
          : cnt === 0
            ? "0 Sources"
            : `${cnt} / ${options.length} Sources`;
        onChange?.();
      });
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    enhanceAllSelects();
    const bodyObs = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType === 1) {
            if (node.tagName === "SELECT") enhanceSelect(node);
            else if (node.querySelectorAll) enhanceAllSelects(node);
          }
        }
      }
    });
    bodyObs.observe(document.body, { childList: true, subtree: true });
  });

  App.customSelect = {
    enhanceSelect,
    enhanceAllSelects,
    renderMultiCheckboxSelect
  };
})((window.App = window.App || {}));
