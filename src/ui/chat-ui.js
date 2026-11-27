(function (App) {
  "use strict";

  const { i18n, aiChat, aiPromptFeed, maskApiKey } = App;
  const DOCK_STATE_KEY = "gpu_ranker_chat_dock_v1";
  const $ = (id) => document.getElementById(id);

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /** Safe rich markdown formatter (HTML-escapes first before formatting). */
  function formatMessageHtml(raw) {
    const codeBlocks = [];
    let text = String(raw || "").replace(/```([a-z0-9_-]*)\n([\s\S]*?)```/gi, (_, lang, code) => {
      const idx = codeBlocks.length;
      const badge = lang ? `<span class="chat-code-lang">${esc(lang)}</span>` : "";
      codeBlocks.push(`<pre class="chat-code">${badge}<code>${esc(code.trimEnd())}</code></pre>`);
      return `\u0000CODEBLOCK_${idx}\u0000`;
    });

    text = esc(text)
      .replace(/^### (.+)$/gm, '<h4 class="chat-md-h">$1</h4>')
      .replace(/^## (.+)$/gm, '<h3 class="chat-md-h">$1</h3>')
      .replace(/^\s*[-*] (.+)$/gm, '<div class="chat-md-li">• $1</div>')
      .replace(/^\s*(\d+)\. (.+)$/gm, '<div class="chat-md-li">$1. $2</div>')
      .replace(/`([^`\n]+)`/g, '<code class="chat-inline-code">$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
      .replace(/\n/g, "<br>");

    return text
      .replace(/(<\/h[34]>|<\/div>)<br>/g, "$1")
      .replace(/\u0000CODEBLOCK_(\d+)\u0000/g, (_, idx) => codeBlocks[Number(idx)] || "");
  }

  function loadDockPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(DOCK_STATE_KEY) || "null");
      if (raw && typeof raw === "object") {
        return {
          open: Boolean(raw.open),
          wide: Boolean(raw.wide),
          showTree: Boolean(raw.showTree)
        };
      }
    } catch { /* ignore */ }
    return { open: window.innerWidth >= 1150, wide: false, showTree: false };
  }

  function saveDockPrefs(prefs) {
    try { localStorage.setItem(DOCK_STATE_KEY, JSON.stringify(prefs)); } catch { /* quota */ }
  }

  function initChatUI() {
    const els = {
      dock: $("chatDock"),
      btnTopToggle: $("btnToggleChatDock"),
      btnCloseDock: $("btnCloseChatDock"),
      btnWide: $("btnChatWide"),
      btnToggleTree: $("btnChatToggleTree"),
      treeDrawer: $("chatTreeDrawer"),
      msgCountPill: $("chatMsgCountPill"),
      sessionSelect: $("chatSessionSelect"),
      btnNewChat: $("btnNewChat"),
      btnRenameChat: $("btnRenameChat"),
      btnDeleteChat: $("btnDeleteChat"),
      btnExportChat: $("btnExportChat"),
      btnClearChatCache: $("btnClearChatCache"),
      treeList: $("chatTreeList"),
      endpointSelect: $("chatEndpointSelect"),
      chkFailover: $("chatFailoverChk"),
      chkListings: $("chatListingsChk"),
      listingsCountBadge: $("chatListingsCount"),
      messages: $("chatMessages"),
      branchBanner: $("chatBranchBanner"),
      branchBannerText: $("chatBranchBannerText"),
      btnCancelBranch: $("btnCancelBranch"),
      input: $("chatInput"),
      btnSend: $("btnChatSend")
    };

    if (!els.dock || !aiChat || !aiPromptFeed) return;

    const dockPrefs = loadDockPrefs();
    let branchParentId = null;
    let sending = false;

    function applyDockState() {
      els.dock.classList.toggle("open", dockPrefs.open);
      els.dock.classList.toggle("wide", dockPrefs.wide);
      els.btnTopToggle?.classList.toggle("btn-primary", dockPrefs.open);
      els.btnTopToggle?.classList.toggle("btn-secondary", !dockPrefs.open);
      els.treeDrawer?.classList.toggle("open", dockPrefs.showTree);
      els.btnToggleTree?.classList.toggle("active", dockPrefs.showTree);
      els.btnWide?.classList.toggle("active", dockPrefs.wide);
      saveDockPrefs(dockPrefs);
    }

    function getListings() {
      const cpuActive = document.getElementById("tab-cpus")?.classList.contains("active");
      const gpus = typeof App.getLoadedListings === "function" ? App.getLoadedListings() : [];
      const cpus = typeof App.getLoadedCpuListings === "function" ? App.getLoadedCpuListings() : [];
      if (cpuActive && cpus.length) return cpus;
      if (cpus.length && !gpus.length) return cpus;
      return gpus;
    }

    function setBranchMode(parentId, prefillText = "") {
      branchParentId = parentId;
      if (parentId) {
        els.branchBanner.classList.add("show");
        els.branchBannerText.textContent = i18n.t("chatBranchingNotice");
        if (prefillText) els.input.value = prefillText;
        els.input.focus();
      } else {
        els.branchBanner.classList.remove("show");
      }
    }

    function renderEndpointSelect(chat) {
      const eps = aiPromptFeed.getEndpoints();
      const opts = [
        `<option value="auto">${esc(i18n.t("chatEndpointAuto"))}</option>`,
        ...eps.map((ep) => {
          const tag = ep.apiKey ? maskApiKey(ep.apiKey) : i18n.t("chatNoKey");
          const disabledNote = ep.enabled ? "" : " [off]";
          return `<option value="${esc(ep.id)}">${esc(ep.label)} · ${esc(ep.model)} (${esc(tag)})${disabledNote}</option>`;
        })
      ];
      els.endpointSelect.innerHTML = opts.join("");
      const wanted = chat.endpointId || "auto";
      els.endpointSelect.value = eps.some((e) => e.id === wanted) ? wanted : "auto";
    }

    function renderSessionsAndTree(chat) {
      const chats = aiChat.listChats();
      els.sessionSelect.innerHTML = chats.map((c) => {
        const count = Math.max(0, Object.keys(c.nodes || {}).length - 1);
        return `<option value="${esc(c.id)}">${esc(c.title)} (${count})</option>`;
      }).join("");
      els.sessionSelect.value = chat.id;

      const totalNodes = Math.max(0, Object.keys(chat.nodes || {}).length - 1);
      els.msgCountPill.textContent = String(totalNodes);

      const outline = aiChat.getTreeOutline(chat.id);
      if (!outline.length) {
        els.treeList.innerHTML = `<div class="chat-tree-empty">${esc(i18n.t("chatTreeEmpty"))}</div>`;
        return;
      }

      els.treeList.innerHTML = outline.map((item) => {
        const { node, depth, isOnActivePath, branchIndex, siblingCount } = item;
        const roleDot = `<span class="chat-tree-dot ${node.role === "user" ? "dot-user" : "dot-ai"}"></span>`;
        const preview = (node.text || "").replace(/\s+/g, " ").slice(0, 44) || "…";
        const branchTag = siblingCount > 1 ? `<span class="chat-tree-branch">${branchIndex + 1}/${siblingCount}</span>` : "";
        const pad = Math.min(depth, 6) * 14;
        return `
          <button type="button"
            class="chat-tree-node ${isOnActivePath ? "active" : ""}"
            style="padding-left:${10 + pad}px"
            data-nid="${esc(node.id)}"
            title="${esc(node.text)}">
            ${roleDot}
            <span class="chat-tree-label">${esc(preview)}</span>
            ${branchTag}
          </button>`;
      }).join("");

      els.treeList.querySelectorAll(".chat-tree-node").forEach((btn) => {
        btn.addEventListener("click", () => {
          setBranchMode(null);
          aiChat.switchBranch(chat.id, btn.dataset.nid);
        });
      });
    }

    function renderMessages(chat) {
      const path = aiChat.getActivePath(chat.id);
      if (!path.length && !sending) {
        const hasKeys = aiPromptFeed.hasConfiguredEndpoint();
        const starters = [
          i18n.t("chatStarterBest"),
          i18n.t("chatStarterCompare"),
          i18n.t("chatStarterUsed")
        ];
        els.messages.innerHTML = `
          <div class="chat-welcome">
            <div class="chat-welcome-icon">✨</div>
            <h3>${esc(i18n.t("chatWelcomeTitle"))}</h3>
            <p>${esc(i18n.t("chatWelcomeDesc"))}</p>
            ${hasKeys ? "" : `<p class="chat-warn">${esc(i18n.t("chatNeedKeyHint"))}</p>`}
            <div class="chat-starters">
              ${starters.map((s) => `<button type="button" class="chat-starter-chip" data-prompt="${esc(s)}">${esc(s)}</button>`).join("")}
            </div>
          </div>`;

        els.messages.querySelectorAll(".chat-starter-chip").forEach((chip) => {
          chip.addEventListener("click", () => {
            els.input.value = chip.dataset.prompt || "";
            handleSend();
          });
        });
        return;
      }

      const cardsHtml = path.map((node) => {
        const sib = aiChat.getSiblingInfo(chat.id, node.id);
        const switcher = sib.total > 1 ? `
          <span class="chat-branch-nav">
            <button type="button" class="chat-mini-btn b-switch" data-target="${esc(sib.prevId || "")}" ${sib.prevId ? "" : "disabled"}>‹</button>
            <span>${sib.index + 1}/${sib.total}</span>
            <button type="button" class="chat-mini-btn b-switch" data-target="${esc(sib.nextId || "")}" ${sib.nextId ? "" : "disabled"}>›</button>
          </span>` : "";

        const tokBadge = node.usage?.totalTokenCount
          ? `<span class="chat-msg-tok">${Number(node.usage.totalTokenCount).toLocaleString()} tok</span>`
          : "";
        const metaRight = node.role === "assistant"
          ? `<span class="chat-msg-model">${esc(node.model || node.endpointLabel || "")}</span>${tokBadge}`
          : "";

        const actions = node.role === "user"
          ? `
            <button type="button" class="chat-msg-btn m-branch" data-nid="${esc(node.id)}" title="${esc(i18n.t("chatEditBranch"))}">✎ ${esc(i18n.t("chatEditBranch"))}</button>
            <button type="button" class="chat-msg-btn m-del" data-nid="${esc(node.id)}" title="Delete">🗑</button>`
          : `
            <button type="button" class="chat-msg-btn m-regen" data-nid="${esc(node.id)}" ${sending ? "disabled" : ""} title="${esc(i18n.t("chatRegenerate"))}">↻ ${esc(i18n.t("chatRegenerate"))}</button>
            <button type="button" class="chat-msg-btn m-copy" data-nid="${esc(node.id)}" title="Copy">📋</button>
            <button type="button" class="chat-msg-btn m-del" data-nid="${esc(node.id)}" title="Delete">🗑</button>`;

        return `
          <article class="chat-msg ${node.role === "user" ? "chat-msg-user" : "chat-msg-ai"} ${node.error ? "chat-msg-err" : ""}">
            <div class="chat-msg-head">
              <span class="chat-msg-avatar">${node.role === "user" ? "You" : "Gemini"}</span>
              ${metaRight}
              ${switcher}
            </div>
            <div class="chat-msg-body">${formatMessageHtml(node.text)}</div>
            <div class="chat-msg-foot">
              <span class="chat-msg-time">${new Date(node.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
              <span class="chat-msg-actions">${actions}</span>
            </div>
          </article>`;
      }).join("");

      const typingHtml = sending
        ? `<article class="chat-msg chat-msg-ai chat-msg-typing"><div class="chat-msg-head"><span class="chat-msg-avatar">Gemini</span></div><div class="chat-typing-dots"><span></span><span></span><span></span></div></article>`
        : "";

      els.messages.innerHTML = cardsHtml + typingHtml;

      els.messages.querySelectorAll(".b-switch").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (btn.dataset.target) {
            setBranchMode(null);
            aiChat.switchBranch(chat.id, btn.dataset.target);
          }
        });
      });

      els.messages.querySelectorAll(".m-branch").forEach((btn) => {
        btn.addEventListener("click", () => {
          const n = chat.nodes[btn.dataset.nid];
          if (n) setBranchMode(n.parentId, n.text);
        });
      });

      els.messages.querySelectorAll(".m-regen").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (sending) return;
          sending = true;
          els.btnSend.disabled = true;
          render();
          els.messages.scrollTop = els.messages.scrollHeight;
          try {
            await aiChat.regenerateNode(chat.id, btn.dataset.nid, {
              endpointId: els.endpointSelect.value,
              allowFailover: els.chkFailover.checked,
              listings: getListings()
            });
          } finally {
            sending = false;
            els.btnSend.disabled = false;
            render();
            els.messages.scrollTop = els.messages.scrollHeight;
          }
        });
      });

      els.messages.querySelectorAll(".m-copy").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const n = chat.nodes[btn.dataset.nid];
          if (!n) return;
          try {
            await navigator.clipboard.writeText(n.text);
            btn.textContent = "✓";
            setTimeout(() => { btn.textContent = "📋"; }, 1200);
          } catch { /* ignore */ }
        });
      });

      els.messages.querySelectorAll(".m-del").forEach((btn) => {
        btn.addEventListener("click", () => aiChat.deleteBranch(chat.id, btn.dataset.nid));
      });
    }

    function render() {
      const chat = aiChat.getActiveChat();
      renderEndpointSelect(chat);
      els.chkFailover.checked = chat.allowFailover !== false;
      els.chkListings.checked = chat.attachListings !== false;
      els.listingsCountBadge.textContent = String(getListings().length);
      renderSessionsAndTree(chat);
      renderMessages(chat);
    }

    async function handleSend() {
      const text = els.input.value.trim();
      if (!text || sending) return;
      const chat = aiChat.getActiveChat();
      const targetParentId = branchParentId !== null ? branchParentId : chat.activeLeafId;

      sending = true;
      els.btnSend.disabled = true;
      els.input.value = "";
      setBranchMode(null);
      render();
      els.messages.scrollTop = els.messages.scrollHeight;

      try {
        await aiChat.sendMessage(chat.id, text, {
          parentId: targetParentId,
          endpointId: els.endpointSelect.value,
          allowFailover: els.chkFailover.checked,
          listings: getListings()
        });
      } finally {
        sending = false;
        els.btnSend.disabled = false;
        render();
        els.messages.scrollTop = els.messages.scrollHeight;
      }
    }

    // ─── Dock & Event Wiring ─────────────────────────────────────────────────
    function toggleDock(forceOpen) {
      dockPrefs.open = typeof forceOpen === "boolean" ? forceOpen : !dockPrefs.open;
      applyDockState();
      if (dockPrefs.open) els.input.focus();
    }

    els.btnTopToggle?.addEventListener("click", () => toggleDock());
    els.btnCloseDock?.addEventListener("click", () => toggleDock(false));
    els.btnWide?.addEventListener("click", () => {
      dockPrefs.wide = !dockPrefs.wide;
      applyDockState();
    });
    els.btnToggleTree?.addEventListener("click", () => {
      dockPrefs.showTree = !dockPrefs.showTree;
      applyDockState();
    });

    els.btnSend.addEventListener("click", handleSend);
    els.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    });

    els.sessionSelect.addEventListener("change", () => {
      setBranchMode(null);
      aiChat.setActiveChat(els.sessionSelect.value);
    });

    els.btnNewChat.addEventListener("click", () => {
      setBranchMode(null);
      aiChat.createChat({
        endpointId: els.endpointSelect.value,
        allowFailover: els.chkFailover.checked,
        attachListings: els.chkListings.checked
      });
    });

    els.btnRenameChat.addEventListener("click", () => {
      const chat = aiChat.getActiveChat();
      const next = window.prompt(i18n.t("chatRenamePrompt"), chat.title);
      if (next && next.trim()) aiChat.renameChat(chat.id, next);
    });

    els.btnDeleteChat.addEventListener("click", () => {
      setBranchMode(null);
      aiChat.deleteChat(aiChat.getActiveChatId());
    });

    els.btnCancelBranch.addEventListener("click", () => setBranchMode(null));

    els.endpointSelect.addEventListener("change", () => {
      aiChat.updateChatSettings(aiChat.getActiveChatId(), { endpointId: els.endpointSelect.value });
    });
    els.chkFailover.addEventListener("change", () => {
      aiChat.updateChatSettings(aiChat.getActiveChatId(), { allowFailover: els.chkFailover.checked });
    });
    els.chkListings.addEventListener("change", () => {
      aiChat.updateChatSettings(aiChat.getActiveChatId(), { attachListings: els.chkListings.checked });
    });

    els.btnExportChat.addEventListener("click", () => {
      const chat = aiChat.getActiveChat();
      const json = aiChat.exportChatJson(chat.id);
      if (!json) return;
      const blob = new Blob([json], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `chat-tree-${chat.id}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    });

    els.btnClearChatCache.addEventListener("click", () => {
      setBranchMode(null);
      aiChat.clearCache();
    });

    document.addEventListener("ai:chat-updated", render);
    document.addEventListener("ai:endpoints-updated", render);
    document.addEventListener("i18n:changed", render);
    document.addEventListener("listings:updated", render);

    App.renderChatTab = render;
    applyDockState();
    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initChatUI);
  } else {
    initChatUI();
  }
})((window.App = window.App || {}));
