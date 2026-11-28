(function (App) {
  "use strict";

  const CHAT_CACHE_KEY = "gpu_ranker_ai_chat_tree_v1";
  const CTX_CACHE_KEY = "gpu_ranker_ai_chat_ctx_v1";
  const MAX_CHATS = 40;

  let uidCounter = 0;
  function uid(prefix = "id") {
    uidCounter = (uidCounter + 1) % 100000;
    return `${prefix}_${Date.now()}_${uidCounter}`;
  }

  function maskApiKey(key) {
    const clean = String(key || "").trim();
    if (!clean) return "no key";
    return clean.length > 6 ? `…${clean.slice(-4)}` : "••••";
  }

  /**
   * Tree-based AI chat history store with localStorage persistence,
   * branching/editing/regeneration, and cached GPU listing context.
   */
  class ChatTreeStore {
    constructor(storageKey = CHAT_CACHE_KEY, ctxCacheKey = CTX_CACHE_KEY) {
      this.storageKey = storageKey;
      this.ctxCacheKey = ctxCacheKey;
      this.state = this._load();
      this._ensureActiveChat();
    }

    _createEmptySession(opts = {}) {
      const now = Date.now();
      const rootId = "root";
      return {
        id: uid("chat"),
        title: opts.title || "New Chat",
        createdAt: now,
        updatedAt: now,
        endpointId: opts.endpointId || "auto",
        allowFailover: opts.allowFailover !== false,
        attachListings: opts.attachListings !== false,
        rootId,
        activeLeafId: rootId,
        nodes: {
          [rootId]: {
            id: rootId,
            parentId: null,
            childrenIds: [],
            activeChildId: null,
            role: "root",
            text: "",
            createdAt: now
          }
        }
      };
    }

    _load() {
      try {
        const raw = JSON.parse(localStorage.getItem(this.storageKey) || "null");
        if (raw && typeof raw === "object" && raw.chats && typeof raw.chats === "object") {
          return {
            activeChatId: raw.activeChatId || null,
            chats: raw.chats
          };
        }
      } catch { /* ignore corrupt cache */ }
      return { activeChatId: null, chats: {} };
    }

    _save() {
      try {
        // Trim oldest chats beyond MAX_CHATS
        const entries = Object.values(this.state.chats).sort((a, b) => b.updatedAt - a.updatedAt);
        if (entries.length > MAX_CHATS) {
          for (const old of entries.slice(MAX_CHATS)) {
            if (old.id !== this.state.activeChatId) delete this.state.chats[old.id];
          }
        }
        localStorage.setItem(this.storageKey, JSON.stringify(this.state));
      } catch { /* localStorage quota */ }
      document.dispatchEvent(new CustomEvent("ai:chat-updated"));
    }

    _ensureActiveChat() {
      const ids = Object.keys(this.state.chats);
      if (!ids.length) {
        const fresh = this._createEmptySession();
        this.state.chats[fresh.id] = fresh;
        this.state.activeChatId = fresh.id;
        this._save();
        return;
      }
      if (!this.state.activeChatId || !this.state.chats[this.state.activeChatId]) {
        const latest = Object.values(this.state.chats).sort((a, b) => b.updatedAt - a.updatedAt)[0];
        this.state.activeChatId = latest.id;
      }
    }

    listChats() {
      return Object.values(this.state.chats).sort((a, b) => b.updatedAt - a.updatedAt);
    }

    getChat(chatId = this.state.activeChatId) {
      return this.state.chats[chatId] || null;
    }

    getActiveChat() {
      this._ensureActiveChat();
      return this.state.chats[this.state.activeChatId];
    }

    getActiveChatId() {
      return this.getActiveChat().id;
    }

    setActiveChat(chatId) {
      if (!this.state.chats[chatId]) return null;
      this.state.activeChatId = chatId;
      this._save();
      return this.state.chats[chatId];
    }

    createChat(opts = {}) {
      const chat = this._createEmptySession(opts);
      this.state.chats[chat.id] = chat;
      this.state.activeChatId = chat.id;
      this._save();
      return chat;
    }

    updateChatSettings(chatId, patch) {
      const chat = this.getChat(chatId);
      if (!chat) return;
      Object.assign(chat, patch, { updatedAt: Date.now() });
      this._save();
    }

    renameChat(chatId, title) {
      const chat = this.getChat(chatId);
      const clean = String(title || "").trim();
      if (!chat || !clean) return;
      chat.title = clean.slice(0, 80);
      chat.updatedAt = Date.now();
      this._save();
    }

    deleteChat(chatId) {
      delete this.state.chats[chatId];
      if (this.state.activeChatId === chatId) this.state.activeChatId = null;
      this._ensureActiveChat();
      this._save();
    }

    clearCache() {
      this.state = { activeChatId: null, chats: {} };
      localStorage.removeItem(this.storageKey);
      localStorage.removeItem(this.ctxCacheKey);
      this._ensureActiveChat();
      this._save();
    }

    getCacheStats() {
      const chats = Object.values(this.state.chats);
      const nodeCount = chats.reduce((sum, c) => sum + Math.max(0, Object.keys(c.nodes || {}).length - 1), 0);
      return { chatCount: chats.length, nodeCount };
    }

    /** Generator walking from root along activeChildId links. */
    *walkActivePath(chat) {
      if (!chat?.nodes) return;
      let cur = chat.nodes[chat.rootId];
      const visited = new Set();
      while (cur && !visited.has(cur.id)) {
        visited.add(cur.id);
        if (cur.id !== chat.rootId) yield cur;
        if (!cur.childrenIds?.length) break;
        const nextId = cur.activeChildId && chat.nodes[cur.activeChildId]
          ? cur.activeChildId
          : cur.childrenIds[cur.childrenIds.length - 1];
        cur = chat.nodes[nextId];
      }
    }

    getActivePath(chatId) {
      const chat = this.getChat(chatId);
      return chat ? Array.from(this.walkActivePath(chat)) : [];
    }

    /** Returns ordered nodes from root's child down to targetNodeId (inclusive). */
    getPathToNode(chat, targetNodeId) {
      const path = [];
      let cur = chat?.nodes?.[targetNodeId];
      const visited = new Set();
      while (cur && cur.id !== chat.rootId && !visited.has(cur.id)) {
        visited.add(cur.id);
        path.push(cur);
        cur = cur.parentId ? chat.nodes[cur.parentId] : null;
      }
      return path.reverse();
    }

    getSiblingInfo(chatId, nodeId) {
      const chat = this.getChat(chatId);
      const node = chat?.nodes?.[nodeId];
      const parent = node?.parentId ? chat.nodes[node.parentId] : null;
      if (!parent || !Array.isArray(parent.childrenIds)) {
        return { index: 0, total: 1, prevId: null, nextId: null };
      }
      const siblings = parent.childrenIds.filter((id) => Boolean(chat.nodes[id]));
      const idx = siblings.indexOf(nodeId);
      return {
        index: idx >= 0 ? idx : 0,
        total: siblings.length || 1,
        prevId: idx > 0 ? siblings[idx - 1] : null,
        nextId: idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1] : null
      };
    }

    switchBranch(chatId, targetNodeId) {
      const chat = this.getChat(chatId);
      const target = chat?.nodes?.[targetNodeId];
      if (!chat || !target || target.id === chat.rootId) return;

      // Update activeChildId links upward to root
      let child = target;
      const upVisited = new Set();
      while (child?.parentId && !upVisited.has(child.id)) {
        upVisited.add(child.id);
        const parent = chat.nodes[child.parentId];
        if (!parent) break;
        parent.activeChildId = child.id;
        child = parent;
      }

      // Walk down target's preferred child chain to update activeLeafId
      let leaf = target;
      const downVisited = new Set();
      while (leaf?.childrenIds?.length && !downVisited.has(leaf.id)) {
        downVisited.add(leaf.id);
        const nextId = leaf.activeChildId && chat.nodes[leaf.activeChildId]
          ? leaf.activeChildId
          : leaf.childrenIds[leaf.childrenIds.length - 1];
        if (!chat.nodes[nextId]) break;
        leaf.activeChildId = nextId;
        leaf = chat.nodes[nextId];
      }

      chat.activeLeafId = leaf.id;
      chat.updatedAt = Date.now();
      this._save();
    }

    /** Depth-first generator yielding flat tree rows for the Tree Explorer UI. */
    *traverseTree(chat, parentId = chat?.rootId, depth = 0, activeSet = null) {
      if (!chat?.nodes) return;
      if (!activeSet) {
        activeSet = new Set(Array.from(this.walkActivePath(chat), (n) => n.id));
      }
      const parent = chat.nodes[parentId];
      if (!parent?.childrenIds?.length) return;
      const total = parent.childrenIds.length;
      for (let i = 0; i < total; i++) {
        const cid = parent.childrenIds[i];
        const child = chat.nodes[cid];
        if (!child) continue;
        yield {
          node: child,
          depth,
          isOnActivePath: activeSet.has(child.id),
          branchIndex: i,
          siblingCount: total
        };
        yield* this.traverseTree(chat, child.id, depth + 1, activeSet);
      }
    }

    getTreeOutline(chatId) {
      const chat = this.getChat(chatId);
      return chat ? Array.from(this.traverseTree(chat)) : [];
    }

    _appendNode(chat, parentId, data) {
      const resolvedParentId = parentId && chat.nodes[parentId] ? parentId : chat.rootId;
      const parent = chat.nodes[resolvedParentId];
      const node = {
        id: uid("n"),
        parentId: resolvedParentId,
        childrenIds: [],
        activeChildId: null,
        createdAt: Date.now(),
        ...data
      };
      chat.nodes[node.id] = node;
      parent.childrenIds.push(node.id);
      parent.activeChildId = node.id;
      chat.activeLeafId = node.id;
      chat.updatedAt = Date.now();
      return node;
    }

    deleteBranch(chatId, nodeId) {
      const chat = this.getChat(chatId);
      const target = chat?.nodes?.[nodeId];
      if (!chat || !target || target.id === chat.rootId) return;

      const parent = chat.nodes[target.parentId];
      // Collect subtree iteratively
      const stack = [nodeId];
      while (stack.length) {
        const id = stack.pop();
        const cur = chat.nodes[id];
        if (!cur) continue;
        for (const cid of cur.childrenIds || []) stack.push(cid);
        delete chat.nodes[id];
      }

      if (parent) {
        parent.childrenIds = (parent.childrenIds || []).filter((id) => id !== nodeId && Boolean(chat.nodes[id]));
        if (parent.activeChildId === nodeId) {
          parent.activeChildId = parent.childrenIds[parent.childrenIds.length - 1] || null;
        }
        // Repair activeLeafId from remaining active child or parent itself
        if (parent.activeChildId) {
          this.switchBranch(chatId, parent.activeChildId);
          return;
        }
        chat.activeLeafId = parent.id;
      }

      chat.updatedAt = Date.now();
      this._save();
    }

    /** Cached GPU listing context builder (only recomputes when loaded items change). */
    buildListingsContext(items = []) {
      if (!Array.isArray(items) || !items.length) return "";
      const matched = items.filter((i) => i.matchType !== "none");
      const first = items[0];
      const last = items[items.length - 1];
      const sig = `${items.length}|${matched.length}|${first?.title}|${first?.price}|${last?.title}|${last?.price}`;

      try {
        const cached = JSON.parse(localStorage.getItem(this.ctxCacheKey) || "null");
        if (cached?.sig === sig && cached.text) return cached.text;
      } catch { /* ignore */ }

      const top = [...matched].sort((a, b) => b.valueScore - a.valueScore).slice(0, 18);
      const lines = top.map((g, idx) =>
        `${idx + 1}. ${g.canonicalName} | Store: ${g.source} | Price: ${g.price} ${g.currency || "TMT"} | Perf: ${g.perfScore} | Value: ${g.valueScore.toFixed(2)} | Cond: ${g.condition} | Title: ${g.title}`
      );
      const text = [
        `Loaded PC Hardware Market Snapshot (${items.length} total listings, ${matched.length} matched to Technical City benchmarks):`,
        ...lines
      ].join("\n");

      try {
        localStorage.setItem(this.ctxCacheKey, JSON.stringify({ sig, text, ts: Date.now() }));
      } catch { /* quota */ }
      return text;
    }

    _buildSystemPrompt(chat, listings = []) {
      const base = [
        "You are an expert PC hardware & GPU buying assistant inside the PC Components Ranker app.",
        "Be concise, practical, and reference exact prices, stores, and Technical City performance/value scores when available."
      ];
      if (chat.attachListings && listings.length) {
        base.push("", this.buildListingsContext(listings));
      }
      return base.join("\n");
    }

    async _generateReply(chat, userNode, options = {}) {
      const pathNodes = this.getPathToNode(chat, userNode.id);
      const messages = pathNodes.map((n) => ({ role: n.role, text: n.text, error: n.error }));
      const systemInstruction = this._buildSystemPrompt(chat, options.listings || []);
      const endpointId = options.endpointId !== undefined ? options.endpointId : chat.endpointId;
      const allowFailover = options.allowFailover !== undefined ? options.allowFailover : chat.allowFailover;

      try {
        const res = await App.aiPromptFeed.runChatWithFallback(messages, {
          systemInstruction,
          endpointId,
          allowFailover,
          actionName: "AI Chat"
        });
        const ep = res.endpoint || {};
        return this._appendNode(chat, userNode.id, {
          role: "assistant",
          text: res.text || "(Empty response)",
          endpointId: ep.id || null,
          endpointLabel: ep.label ? `${ep.label} (${maskApiKey(ep.apiKey)})` : "AI",
          model: res.usedModel || ep.model || "",
          usage: res.usage || null,
          error: null
        });
      } catch (err) {
        return this._appendNode(chat, userNode.id, {
          role: "assistant",
          text: `Error: ${err.message}`,
          endpointId: endpointId || null,
          endpointLabel: "Failed",
          model: "",
          usage: null,
          error: err.message
        });
      } finally {
        this._save();
      }
    }

    async sendMessage(chatId, text, options = {}) {
      const chat = this.getChat(chatId) || this.getActiveChat();
      const clean = String(text || "").trim();
      if (!clean) throw new Error("Message cannot be empty.");

      const parentId = options.parentId !== undefined ? options.parentId : chat.activeLeafId;
      if (chat.title === "New Chat") {
        chat.title = clean.length > 42 ? `${clean.slice(0, 42)}…` : clean;
      }

      const userNode = this._appendNode(chat, parentId, {
        role: "user",
        text: clean,
        endpointId: options.endpointId || chat.endpointId || "auto"
      });
      this._save();

      const assistantNode = await this._generateReply(chat, userNode, options);
      return { chat, userNode, assistantNode };
    }

    async regenerateNode(chatId, assistantNodeId, options = {}) {
      const chat = this.getChat(chatId);
      const target = chat?.nodes?.[assistantNodeId];
      if (!chat || !target || !target.parentId) throw new Error("Node not found.");
      const userNode = chat.nodes[target.parentId];
      if (!userNode || userNode.role !== "user") throw new Error("Can only regenerate under a user message.");
      const assistantNode = await this._generateReply(chat, userNode, options);
      return { chat, userNode, assistantNode };
    }

    exportChatJson(chatId) {
      const chat = this.getChat(chatId);
      return chat ? JSON.stringify(chat, null, 2) : null;
    }

    importChatJson(jsonStr) {
      const parsed = JSON.parse(jsonStr);
      if (!parsed || !parsed.nodes || !parsed.rootId || !parsed.nodes[parsed.rootId]) {
        throw new Error("Invalid chat tree JSON.");
      }
      parsed.id = uid("chat");
      parsed.updatedAt = Date.now();
      this.state.chats[parsed.id] = parsed;
      this.state.activeChatId = parsed.id;
      this._save();
      return parsed;
    }
  }

  App.ChatTreeStore = ChatTreeStore;
  App.aiChat = new ChatTreeStore();
  App.maskApiKey = maskApiKey;
})((window.App = window.App || {}));
