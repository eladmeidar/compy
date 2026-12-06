(() => {
  "use strict";

  // =========================================================================
  // Constants & Catalogs
  // =========================================================================

  const COMFY_PALETTE = [
    { name: "Red", hex: "#ef4444" },
    { name: "Yellow", hex: "#facc15" },
    { name: "Blue", hex: "#3b82f6" },
    { name: "Green", hex: "#22c55e" },
    { name: "Orange", hex: "#f97316" },
    { name: "Purple", hex: "#a855f7" },
    { name: "Pink", hex: "#ec4899" },
    { name: "Cyan", hex: "#06b6d4" },
  ];

  const GROUP_ORDER = [
    { id: "colors", label: "Colors" },
    { id: "characters", label: "Characters" },
    { id: "piano", label: "Piano" },
    { id: "phone", label: "Phone" },
    { id: "roller", label: "Roller" },
    { id: "special", label: "Special" },
    { id: "other", label: "Other" },
  ];

  const APP_PRESETS = [
    { name: "Devin", bundleId: "com.exafunction.windsurf" },
    { name: "Grok Bot", bundleId: "com.anysphere.sand" },
    { name: "Cursor", bundleId: "com.todesktop.230313mzl4w4u92" },
  ];

  let installedAppsCache = [...APP_PRESETS.map((p) => ({ ...p, featured: true }))];

  function resolveAppDisplayName(bundleIdOrName) {
    if (!bundleIdOrName) return "(app)";
    const found = installedAppsCache.find(
      (a) => a.bundleId === bundleIdOrName || a.name.toLowerCase() === String(bundleIdOrName).toLowerCase()
    );
    if (found) return found.name;
    const preset = APP_PRESETS.find((p) => p.bundleId === bundleIdOrName);
    return preset ? preset.name : bundleIdOrName;
  }

  async function loadInstalledApps(forceRefresh = false) {
    try {
      const res = await apiRequest("GET", forceRefresh ? "/api/apps?refresh=1" : "/api/apps");
      if (res && Array.isArray(res.apps) && res.apps.length > 0) {
        installedAppsCache = res.apps;
        populateLayerAppSelect();
        renderButtonPad();
        if (store.selectedKeyId && !store.mappingDirty) {
          renderInspector();
        }
      }
    } catch {
      // Fallback to APP_PRESETS
    }
  }

  function populateAppSelectOptions(selectEl, currentValue, includeNoneLabel = null) {
    selectEl.innerHTML = "";
    if (includeNoneLabel) {
      const noneOpt = document.createElement("option");
      noneOpt.value = "";
      noneOpt.textContent = includeNoneLabel;
      if (!currentValue) noneOpt.selected = true;
      selectEl.appendChild(noneOpt);
    }

    const featured = installedAppsCache.filter((a) => a.featured);
    const others = installedAppsCache.filter((a) => !a.featured);
    let matched = false;

    const addGroup = (label, list) => {
      if (!list.length) return;
      const og = document.createElement("optgroup");
      og.label = label;
      for (const app of list) {
        const opt = document.createElement("option");
        opt.value = app.bundleId;
        opt.textContent = app.name;
        if (
          currentValue &&
          (app.bundleId === currentValue || app.name.toLowerCase() === currentValue.toLowerCase())
        ) {
          opt.selected = true;
          matched = true;
        }
        og.appendChild(opt);
      }
      selectEl.appendChild(og);
    };

    addGroup("Pinned & Dev Apps", featured);
    addGroup("All Installed Apps", others);

    if (!includeNoneLabel) {
      const customOpt = document.createElement("option");
      customOpt.value = "__custom__";
      customOpt.textContent = "Other (type app name or bundle ID)...";
      if (!matched) customOpt.selected = true;
      selectEl.appendChild(customOpt);
    }
    return matched;
  }

  function populateLayerAppSelect(currentBundle = "") {
    const sel = document.getElementById("layer-app-select");
    if (!sel) return;
    populateAppSelectOptions(sel, currentBundle, "None (manual / pinned layer)");
  }

  const COMMON_KEYS = [
    "enter", "esc", "tab", "space", "backspace", "delete",
    "up", "down", "left", "right",
    "a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m",
    "n", "o", "p", "q", "r", "s", "t", "u", "v", "w", "x", "y", "z",
    "0", "1", "2", "3", "4", "5", "6", "7", "8", "9",
    "f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12",
    "/", ".", ",", "-", "=", "[", "]", "`",
  ];

  const MODIFIERS = [
    { id: "cmd", label: "Cmd", symbol: "\u2318" },
    { id: "ctrl", label: "Ctrl", symbol: "\u2303" },
    { id: "opt", label: "Opt", symbol: "\u2325" },
    { id: "shift", label: "Shift", symbol: "\u21E7" },
  ];

  const ACTION_TYPES = [
    { id: "hotkey", label: "Hotkey" },
    { id: "prompt", label: "Prompt Text" },
    { id: "focus_app", label: "Focus App" },
    { id: "grokbot_agent", label: "Grok Bot Agent" },
    { id: "switch_layer", label: "Switch Layer" },
    { id: "shell", label: "Shell Command" },
    { id: "sequence", label: "Multi-Step Sequence" },
  ];

  const QUICK_PRESETS = [
    {
      chip: "Focus Devin",
      label: "Focus Devin",
      action: { type: "focus_app", bundleId: "com.exafunction.windsurf", pinLayerId: null },
    },
    {
      chip: "Focus Grok Bot",
      label: "Focus Grok Bot",
      action: { type: "focus_app", bundleId: "com.anysphere.sand", pinLayerId: null },
    },
    {
      chip: "Focus Cursor",
      label: "Focus Cursor",
      action: { type: "focus_app", bundleId: "com.todesktop.230313mzl4w4u92", pinLayerId: null },
    },
    {
      chip: "Cycle AI Layers",
      label: "Cycle AI",
      action: { type: "switch_layer", mode: "cycle", cycleLayers: ["devin", "grokbot", "cursor"] },
    },
    {
      chip: "Auto Layer",
      label: "Auto Layer",
      action: { type: "switch_layer", mode: "auto" },
    },
    {
      chip: "Stop / Esc",
      label: "Stop",
      action: { type: "hotkey", key: "esc", modifiers: [] },
    },
    {
      chip: "Approve (Cmd+Enter)",
      label: "Approve",
      action: { type: "hotkey", key: "enter", modifiers: ["cmd"] },
    },
    {
      chip: "New Chat (Cmd+N)",
      label: "New Chat",
      action: { type: "hotkey", key: "n", modifiers: ["cmd"] },
    },
    {
      chip: "New Chat (Cmd+L)",
      label: "New Chat",
      action: { type: "hotkey", key: "l", modifiers: ["cmd"] },
    },
    {
      chip: 'Prompt: "Continue"',
      label: "Continue",
      action: { type: "prompt", text: "Continue", pressEnter: true },
    },
    {
      chip: 'Prompt: "Run tests"',
      label: "Run Tests",
      action: { type: "prompt", text: "Run tests and fix any failures", pressEnter: true },
    },
    {
      chip: 'Prompt: "Commit"',
      label: "Commit",
      action: { type: "prompt", text: "Commit changes", pressEnter: true },
    },
  ];

  const DEFAULT_SYSTEM_SOUNDS = [
    "Basso", "Blow", "Bottle", "Frog", "Funk", "Glass", "Hero",
    "Morse", "Ping", "Pop", "Purr", "Sosumi", "Submarine", "Tink",
  ];

  // =========================================================================
  // Application Store
  // =========================================================================

  const store = {
    state: null,
    config: null,
    sounds: { system: [...DEFAULT_SYSTEM_SOUNDS], custom: [] },
    activities: [],
    selectedLayerId: "global",
    selectedKeyId: null,
    mappingDraft: null,
    mappingDirty: false,
    hwEditOpen: false,

    // Record mode transient state
    recCapture: null, // { keyId, rawHex, kind, isExisting }
    recType: "button",
    recStream: [],

    // Layer modal state
    layerModalMode: "create", // "create" | "edit"
    layerModalEditId: null,

    // WebSocket state
    ws: null,
    wsRetryMs: 1000,
    wsReconnectTimer: null,
  };

  // =========================================================================
  // Utility Helpers
  // =========================================================================

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeColor(color, fallback = "#3b82f6") {
    if (typeof color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(color.trim())) {
      return color.trim();
    }
    return fallback;
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function formatTime(isoStr) {
    try {
      const d = new Date(isoStr);
      if (Number.isNaN(d.getTime())) return "--:--:--";
      const hh = String(d.getHours()).padStart(2, "0");
      const mm = String(d.getMinutes()).padStart(2, "0");
      const ss = String(d.getSeconds()).padStart(2, "0");
      const ms = String(d.getMilliseconds()).padStart(3, "0");
      return `${hh}:${mm}:${ss}.${ms}`;
    } catch {
      return "--:--:--";
    }
  }

  function getLayer(layerId) {
    if (!store.config || !store.config.layers) return null;
    return store.config.layers[layerId] || null;
  }

  function getLayerName(layerId) {
    const l = getLayer(layerId);
    return l ? l.name : layerId || "Global";
  }

  function getOrderedLayers() {
    if (!store.config || !store.config.layers) return [];
    const seen = new Set();
    const list = [];
    for (const id of store.config.layerOrder || []) {
      if (store.config.layers[id] && !seen.has(id)) {
        list.push(store.config.layers[id]);
        seen.add(id);
      }
    }
    for (const id of Object.keys(store.config.layers)) {
      if (!seen.has(id)) {
        list.push(store.config.layers[id]);
        seen.add(id);
      }
    }
    return list;
  }

  function defaultActionForType(type) {
    switch (type) {
      case "hotkey":
        return { type: "hotkey", key: "enter", modifiers: ["cmd"], mode: "tap" };
      case "prompt":
        return { type: "prompt", text: "", pressEnter: true };
      case "focus_app":
        return { type: "focus_app", bundleId: "com.exafunction.windsurf", pinLayerId: null };
      case "grokbot_agent":
        return { type: "grokbot_agent", agentId: "", prompt: "" };
      case "switch_layer":
        return { type: "switch_layer", mode: "cycle", cycleLayers: ["devin", "grokbot", "cursor"] };
      case "shell":
        return { type: "shell", command: "", cwd: "" };
      case "sequence":
        return {
          type: "sequence",
          steps: [
            { action: { type: "hotkey", key: "enter", modifiers: ["cmd"] }, delayMs: 0 },
          ],
        };
      default:
        return { type: "hotkey", key: "esc", modifiers: [] };
    }
  }

  function summarizeAction(action) {
    if (!action || !action.type) return "No action";
    switch (action.type) {
      case "hotkey": {
        const modMap = { cmd: "\u2318", ctrl: "\u2303", opt: "\u2325", shift: "\u21E7" };
        const mods = (action.modifiers || []).map((m) => modMap[m] || m).join("");
        const keyLabel = (action.key || "").toUpperCase();
        const combo = `${mods}${keyLabel || "?"}`;
        if (action.mode === "hold") return `Hold ${combo}`;
        if (action.mode === "release") return `Release ${combo}`;
        return combo;
      }
      case "prompt": {
        const snippet = (action.text || "").trim().replace(/\s+/g, " ");
        const short = snippet.length > 26 ? `${snippet.slice(0, 25)}\u2026` : snippet || "(empty)";
        return `Prompt: "${short}"${action.pressEnter ? " \u21B5" : ""}`;
      }
      case "focus_app": {
        const name = resolveAppDisplayName(action.bundleId);
        return action.pinLayerId
          ? `Focus ${name} + Pin ${getLayerName(action.pinLayerId)}`
          : `Focus ${name}`;
      }
      case "grokbot_agent": {
        const raw = (action.agentId || "").trim();
        const shortId = raw.length > 22 ? `${raw.slice(0, 21)}\u2026` : raw || "(bot)";
        return action.prompt && action.prompt.trim()
          ? `Grok Bot ${shortId} + prompt`
          : `Grok Bot: ${shortId}`;
      }
      case "switch_layer": {
        if (action.mode === "auto") return "Layer: Auto";
        if (action.mode === "pin") return `Pin: ${getLayerName(action.layerId)}`;
        if (action.mode === "cycle") {
          const names = (action.cycleLayers || []).map(getLayerName);
          return names.length ? `Cycle: ${names.join(" \u2192 ")}` : "Cycle Layers";
        }
        return "Switch Layer";
      }
      case "shell": {
        const cmd = (action.command || "").trim();
        const short = cmd.length > 26 ? `${cmd.slice(0, 25)}\u2026` : cmd || "(empty)";
        return `$ ${short}`;
      }
      case "sequence": {
        const count = Array.isArray(action.steps) ? action.steps.length : 0;
        return `Sequence (${count} ${count === 1 ? "step" : "steps"})`;
      }
      default:
        return String(action.type);
    }
  }

  function showToast(message, variant = "info", durationMs = 2800) {
    const stack = document.getElementById("toast-stack");
    const el = document.createElement("div");
    el.className = `toast toast-${variant}`;
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(6px)";
      el.style.transition = "opacity 0.2s, transform 0.2s";
      setTimeout(() => el.remove(), 220);
    }, durationMs);
  }

  // =========================================================================
  // HTTP API Client
  // =========================================================================

  async function apiRequest(method, path, body) {
    const opts = {
      method,
      headers: {},
    };
    if (body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(path, opts);
    let data = null;
    try {
      data = await res.json();
    } catch {
      // ignore non-JSON body
    }
    if (!res.ok) {
      const msg = (data && (data.error || data.message)) || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return data;
  }

  // =========================================================================
  // WebSocket Client
  // =========================================================================

  function setWsDot(status) {
    const dot = document.getElementById("ws-status-dot");
    dot.classList.remove("ws-connected", "ws-disconnected");
    if (status === "connected") {
      dot.classList.add("ws-connected");
      dot.title = "Live WebSocket Connected";
    } else if (status === "disconnected") {
      dot.classList.add("ws-disconnected");
      dot.title = "WebSocket Disconnected — Reconnecting...";
    } else {
      dot.title = "WebSocket Connecting...";
    }
  }

  function connectWebSocket() {
    if (store.wsReconnectTimer) {
      clearTimeout(store.wsReconnectTimer);
      store.wsReconnectTimer = null;
    }
    if (store.ws && (store.ws.readyState === WebSocket.OPEN || store.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    setWsDot("connecting");
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/ws`);
    store.ws = ws;

    ws.addEventListener("open", () => {
      store.wsRetryMs = 1000;
      setWsDot("connected");
    });

    ws.addEventListener("message", (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        handleWsMessage(msg);
      } catch (err) {
        console.error("WS parse error:", err);
      }
    });

    ws.addEventListener("close", () => {
      setWsDot("disconnected");
      store.ws = null;
      const delay = store.wsRetryMs;
      store.wsRetryMs = Math.min(store.wsRetryMs * 1.5, 5000);
      store.wsReconnectTimer = setTimeout(connectWebSocket, delay);
    });

    ws.addEventListener("error", () => {
      ws.close();
    });
  }

  function handleWsMessage(msg) {
    if (!msg || !msg.type) return;
    switch (msg.type) {
      case "snapshot":
        applySnapshot(msg);
        break;
      case "state":
        applyState(msg.state);
        break;
      case "config":
        applyConfig(msg.config);
        break;
      case "hid_event":
        handleHidEvent(msg.event, msg.button, msg.recordMode);
        break;
      case "activity":
        if (msg.entry) {
          pushActivityEntry(msg.entry);
        }
        break;
    }
  }

  function applySnapshot(data) {
    if (data.sounds) {
      store.sounds = {
        system: Array.isArray(data.sounds.system) && data.sounds.system.length
          ? data.sounds.system
          : [...DEFAULT_SYSTEM_SOUNDS],
        custom: Array.isArray(data.sounds.custom) ? data.sounds.custom : [],
      };
    }
    if (data.config) {
      store.config = data.config;
      ensureValidSelection();
    }
    if (data.state) {
      store.state = data.state;
      if (Array.isArray(data.state.recentActivity)) {
        // Show newest first
        store.activities = [...data.state.recentActivity].sort(
          (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        );
      }
    }
    renderAll();
  }

  function applyState(nextState) {
    if (!nextState) return;
    const prevRec = store.state ? store.state.recordMode : false;
    store.state = nextState;
    if (Array.isArray(nextState.recentActivity) && nextState.recentActivity.length === 0 && store.activities.length > 0) {
      store.activities = [];
      renderActivityLog();
    }
    renderStatusBar();
    renderPermissionBanner();
    renderLayerBar();
    if (prevRec !== nextState.recordMode) {
      renderRecordDrawerVisibility();
    }
  }

  function applyConfig(nextConfig) {
    if (!nextConfig) return;
    const prevSelectedKey = store.selectedKeyId;
    const prevSelectedLayer = store.selectedLayerId;
    store.config = nextConfig;
    ensureValidSelection();

    renderStatusBar();
    renderLayerBar();
    renderButtonPad();

    // Only reload inspector draft if selection changed, selected button was removed, or form isn't dirty
    const selectionChanged =
      prevSelectedKey !== store.selectedKeyId || prevSelectedLayer !== store.selectedLayerId;
    if (selectionChanged || !store.mappingDirty) {
      loadInspectorDraft();
      renderInspector();
    } else {
      // Refresh header/context without clobbering form inputs
      renderInspectorHeaderAndContext();
    }
  }

  function ensureValidSelection() {
    if (!store.config) return;
    const layers = store.config.layers || {};
    if (!layers[store.selectedLayerId]) {
      store.selectedLayerId = layers.global ? "global" : Object.keys(layers)[0] || "global";
    }
    const buttons = store.config.buttons || {};
    if (store.selectedKeyId && !buttons[store.selectedKeyId]) {
      store.selectedKeyId = null;
      store.mappingDraft = null;
      store.mappingDirty = false;
      store.hwEditOpen = false;
    }
  }

  function pushActivityEntry(entry) {
    const existsIdx = store.activities.findIndex((a) => a.id === entry.id);
    if (existsIdx >= 0) {
      store.activities[existsIdx] = entry;
    } else {
      store.activities.unshift(entry);
      if (store.activities.length > 200) {
        store.activities.length = 200;
      }
    }
    renderActivityLog();
  }

  // =========================================================================
  // Live HID Event Handler (Flash + Record Mode Capture)
  // =========================================================================

  function handleHidEvent(event, button, recordMode) {
    if (!event || !event.keyId) return;
    flashButtonTile(event.keyId);

    const inRecordMode = Boolean(recordMode || (store.state && store.state.recordMode));
    if (inRecordMode) {
      handleRecordHidEvent(event, button);
    }
    updatePermissionsLiveTest(event, button);
  }

  function flashButtonTile(keyId) {
    const tiles = document.querySelectorAll(".btn-tile");
    for (const tile of tiles) {
      if (tile.dataset.keyId === keyId) {
        tile.classList.remove("hid-flash");
        // Force reflow so rapid presses re-trigger animation
        void tile.getBoundingClientRect();
        tile.classList.add("hid-flash");
        setTimeout(() => tile.classList.remove("hid-flash"), 440);
      }
    }
  }

  // =========================================================================
  // Render: Top Status Bar & Permissions Banner
  // =========================================================================

  function renderStatusBar() {
    const st = store.state;
    if (!st) return;

    // USB Badge
    const usbBadge = document.getElementById("usb-badge");
    const usbLabel = document.getElementById("usb-label");
    usbBadge.classList.remove("status-seized", "status-unseized", "status-disconnected");

    const dev = st.device || {};
    const vidHex = typeof dev.vendorId === "number" ? `0x${dev.vendorId.toString(16).toUpperCase()}` : "";
    const pidHex = typeof dev.productId === "number" ? `0x${dev.productId.toString(16).toUpperCase()}` : "";
    const product = dev.product || "COMFY-5";

    if (dev.connected && dev.seized) {
      usbBadge.classList.add("status-seized");
      usbLabel.textContent = "COMFY-5 Seized";
      usbBadge.title = `${product} (${vidHex}:${pidHex}) — Exclusive capture active`;
    } else if (dev.connected && !dev.seized) {
      usbBadge.classList.add("status-unseized");
      usbLabel.textContent = "Connected (Not Seized)";
      usbBadge.title = `${product} (${vidHex}:${pidHex}) — Input Monitoring permission needed to seize`;
    } else {
      usbBadge.classList.add("status-disconnected");
      usbLabel.textContent = "COMFY-5 Disconnected";
      usbBadge.title = `Waiting for USB device ${vidHex}:${pidHex}`;
    }

    // Active Layer & Frontmost App Pill
    const livePill = document.getElementById("live-layer-pill");
    const modeEl = document.getElementById("live-layer-mode");
    const layerNameEl = document.getElementById("live-layer-name");
    const appNameEl = document.getElementById("live-app-name");
    const unpinBtn = document.getElementById("btn-top-unpin");

    const isPinned = Boolean(st.pinnedLayerId);
    livePill.classList.toggle("is-pinned", isPinned);
    modeEl.textContent = isPinned ? "PINNED" : "AUTO";
    layerNameEl.textContent = getLayerName(st.effectiveLayerId);

    if (st.frontmostApp && st.frontmostApp.name) {
      appNameEl.textContent = `\u00B7 ${st.frontmostApp.name}`;
      livePill.title = `Frontmost App: ${st.frontmostApp.name} (${st.frontmostApp.bundleId || ""})`;
    } else {
      appNameEl.textContent = "";
      livePill.title = "Effective Layer";
    }
    unpinBtn.classList.toggle("hidden", !isPinned);

    // Record Button
    const recBtn = document.getElementById("btn-record-toggle");
    const recLbl = document.getElementById("btn-record-label");
    recBtn.classList.toggle("active", Boolean(st.recordMode));
    recBtn.setAttribute("aria-pressed", String(Boolean(st.recordMode)));
    recLbl.textContent = st.recordMode ? "Recording..." : "Record Buttons";

    // Pause Button
    const pauseBtn = document.getElementById("btn-pause-toggle");
    const pauseLbl = document.getElementById("btn-pause-label");
    const pauseIcon = document.getElementById("pause-icon");
    pauseBtn.classList.toggle("paused", Boolean(st.paused));
    pauseBtn.setAttribute("aria-pressed", String(Boolean(st.paused)));
    pauseLbl.textContent = st.paused ? "Resume" : "Pause";
    pauseIcon.innerHTML = st.paused ? "&#9654;" : "&#10074;&#10074;";
  }

  function renderPermissionBanner() {
    const st = store.state;
    const banner = document.getElementById("permission-banner");
    if (!st) {
      banner.classList.add("hidden");
      return;
    }

    const perms = st.permissions || {};
    const dev = st.device || {};
    const needsAccessibility = perms.accessibility === false;
    const imDenied = perms.inputMonitoring === "denied";
    const hasDevPermErr = Boolean(dev.permissionError);

    const shouldShow = needsAccessibility || imDenied || hasDevPermErr;
    banner.classList.toggle("hidden", !shouldShow);
    renderPermissionsWalkthrough();
    if (!shouldShow) return;

    const imPill = document.getElementById("perm-pill-im");
    const axPill = document.getElementById("perm-pill-ax");
    const detailEl = document.getElementById("permission-error-detail");

    imPill.className = "perm-pill";
    if (perms.inputMonitoring === "granted") {
      imPill.classList.add("ok");
      imPill.textContent = "Input Monitoring: Granted";
    } else if (perms.inputMonitoring === "denied") {
      imPill.classList.add("bad");
      imPill.textContent = "Input Monitoring: Denied";
    } else {
      imPill.classList.add("warn");
      imPill.textContent = "Input Monitoring: Unknown";
    }

    axPill.className = "perm-pill";
    if (perms.accessibility) {
      axPill.classList.add("ok");
      axPill.textContent = "Accessibility: Granted";
    } else {
      axPill.classList.add("bad");
      axPill.textContent = "Accessibility: Not Granted";
    }

    const detailMsg = dev.permissionError || perms.message || "";
    if (detailMsg) {
      detailEl.textContent = detailMsg;
      detailEl.classList.remove("hidden");
    } else {
      detailEl.classList.add("hidden");
    }
  }

  // =========================================================================
  // Permissions Walkthrough Modal
  // =========================================================================

  let permEnvCache = null;

  async function loadPermissionEnv() {
    try {
      const info = await apiRequest("GET", "/api/permissions/info");
      if (info && info.env) {
        permEnvCache = info.env;
        renderPermissionsWalkthrough();
      }
    } catch {
      // Non-fatal
    }
  }

  function renderPermissionsWalkthrough() {
    const st = store.state;
    const perms = (st && st.permissions) || {};
    const dev = (st && st.device) || {};
    const imOk = perms.inputMonitoring === "granted" || Boolean(dev.seized);
    const axOk = Boolean(perms.accessibility);
    const seizedOk = Boolean(dev.connected && dev.seized);
    const readyCount = (imOk ? 1 : 0) + (axOk ? 1 : 0);

    // Topbar walkthrough button
    const navBtn = document.getElementById("btn-perm-walkthrough");
    const navLbl = document.getElementById("btn-perm-nav-label");
    if (navBtn && navLbl) {
      navBtn.classList.remove("needs-setup", "all-ok");
      if (imOk && axOk && seizedOk) {
        navBtn.classList.add("all-ok");
        navLbl.textContent = "Permissions OK";
      } else {
        navBtn.classList.add("needs-setup");
        navLbl.textContent = `Permissions (${readyCount}/2)`;
      }
    }

    // Populate detected host app environment
    if (permEnvCache) {
      const name = permEnvCache.recommendedTargetName || "Terminal";
      const path = permEnvCache.recommendedTargetPath || "";
      const targetNameEl = document.getElementById("pw-target-name");
      const targetPathEl = document.getElementById("pw-target-path");
      const nativePathEl = document.getElementById("pw-native-path");
      const bunPathEl = document.getElementById("pw-bun-path");
      const hintEl = document.getElementById("pw-env-hint");
      if (targetNameEl) targetNameEl.textContent = name;
      if (targetPathEl) targetPathEl.textContent = path;
      if (nativePathEl) nativePathEl.textContent = permEnvCache.nativeBinaryPath || "";
      if (bunPathEl) bunPathEl.textContent = permEnvCache.bunPath || "";
      if (hintEl) {
        hintEl.textContent = permEnvCache.launchedViaApp
          ? `Compy was launched inside ${name}. macOS requires Input Monitoring & Accessibility to be toggled ON for ${name}.`
          : `Compy is running directly via ${name}. Toggle ${name} (or native/compy-hid) ON in both steps below.`;
      }
      for (const el of document.querySelectorAll(".pw-app-inline")) {
        el.textContent = name;
      }
    }

    // Overall progress pill
    const progPill = document.getElementById("pw-progress-pill");
    if (progPill) {
      progPill.classList.toggle("ok", imOk && axOk && seizedOk);
      if (imOk && axOk && seizedOk) {
        progPill.textContent = "All Ready";
      } else if (imOk && axOk && !seizedOk) {
        progPill.textContent = "Reconnect Needed";
      } else {
        progPill.textContent = `${readyCount} / 2 Granted`;
      }
    }

    // Step 1: Input Monitoring
    const step1 = document.getElementById("pw-step-1");
    const num1 = document.getElementById("pw-num-1");
    const badgeIm = document.getElementById("pw-badge-im");
    if (step1 && num1 && badgeIm) {
      step1.classList.toggle("is-done", imOk);
      num1.textContent = imOk ? "\u2713" : "1";
      badgeIm.className = `perm-pill ${imOk ? "ok" : "bad"}`;
      badgeIm.textContent = imOk ? "Granted" : perms.inputMonitoring === "denied" ? "Action Needed" : "Unknown";
    }

    // Step 2: Accessibility
    const step2 = document.getElementById("pw-step-2");
    const num2 = document.getElementById("pw-num-2");
    const badgeAx = document.getElementById("pw-badge-ax");
    if (step2 && num2 && badgeAx) {
      step2.classList.toggle("is-done", axOk);
      num2.textContent = axOk ? "\u2713" : "2";
      badgeAx.className = `perm-pill ${axOk ? "ok" : "bad"}`;
      badgeAx.textContent = axOk ? "Granted" : "Action Needed";
    }

    // Step 3: Seize & Verify
    const step3 = document.getElementById("pw-step-3");
    const num3 = document.getElementById("pw-num-3");
    const badgeSeize = document.getElementById("pw-badge-seize");
    if (step3 && num3 && badgeSeize) {
      const step3Done = imOk && axOk && seizedOk;
      step3.classList.toggle("is-done", step3Done);
      num3.textContent = step3Done ? "\u2713" : "3";
      badgeSeize.className = `perm-pill ${seizedOk ? "ok" : dev.connected ? "warn" : "bad"}`;
      badgeSeize.textContent = seizedOk ? "COMFY-5 Seized" : dev.connected ? "Not Seized Yet" : "Disconnected";
    }

    // Step 3 Checklist items
    const chkIm = document.getElementById("pw-chk-im");
    const chkAx = document.getElementById("pw-chk-ax");
    const chkUsb = document.getElementById("pw-chk-usb");
    if (chkIm) {
      chkIm.className = `pw-check-item ${imOk ? "ok" : "bad"}`;
      chkIm.innerHTML = `<span class="pw-chk-icon">${imOk ? "\u2713" : "\u2715"}</span> Input Monitoring`;
    }
    if (chkAx) {
      chkAx.className = `pw-check-item ${axOk ? "ok" : "bad"}`;
      chkAx.innerHTML = `<span class="pw-chk-icon">${axOk ? "\u2713" : "\u2715"}</span> Accessibility`;
    }
    if (chkUsb) {
      chkUsb.className = `pw-check-item ${seizedOk ? "ok" : "bad"}`;
      chkUsb.innerHTML = `<span class="pw-chk-icon">${seizedOk ? "\u2713" : "\u2715"}</span> ${
        seizedOk ? "COMFY-5 Seized" : dev.connected ? "COMFY-5 Connected (Not Seized)" : "COMFY-5 Disconnected"
      }`;
    }
  }

  function updatePermissionsLiveTest(event, button) {
    const box = document.getElementById("pw-live-test");
    const textEl = document.getElementById("pw-live-test-text");
    if (!box || !textEl) return;
    const label = button && button.label ? `${button.label} (${event.keyId})` : event.keyId;
    box.classList.add("signal-ok");
    textEl.textContent = `Signal received! ${event.kind.toUpperCase()} ${label} \u00B7 [${event.rawHex || ""}]`;
  }

  function openPermissionsModal() {
    const backdrop = document.getElementById("perm-modal-backdrop");
    backdrop.classList.remove("hidden");
    loadPermissionEnv();
    renderPermissionsWalkthrough();
  }

  function closePermissionsModal() {
    document.getElementById("perm-modal-backdrop").classList.add("hidden");
  }

  async function copyPathText(text, label) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${label} path`, "success");
    } catch {
      showToast(text, "info");
    }
  }

  // =========================================================================
  // Templates Browser & Saver Modal
  // =========================================================================

  let templatesCache = [];
  let templateApplyMode = "merge";

  async function loadTemplates() {
    try {
      const res = await apiRequest("GET", "/api/templates");
      templatesCache = (res && res.templates) || [];
      renderTemplatesList();
    } catch (err) {
      showToast(`Failed to load templates: ${err.message}`, "error");
    }
  }

  function renderTemplatesList() {
    const listEl = document.getElementById("tpl-list");
    const pillEl = document.getElementById("tpl-count-pill");
    if (pillEl) {
      pillEl.textContent = `${templatesCache.length} template${templatesCache.length === 1 ? "" : "s"}`;
    }
    if (!listEl) return;

    if (templatesCache.length === 0) {
      listEl.innerHTML = `<div class="activity-empty">No templates saved yet. Save your current setup above!</div>`;
      return;
    }

    listEl.innerHTML = templatesCache
      .map((tpl) => {
        const badge = tpl.builtin
          ? `<span class="tpl-badge builtin">Built-in</span>`
          : `<span class="tpl-badge saved">Saved</span>`;
        const tags = (tpl.tags || [])
          .map((t) => `<span class="tpl-tag">${esc(t)}</span>`)
          .join("");
        const deleteBtn = tpl.builtin
          ? ""
          : `<button type="button" class="btn btn-xs btn-danger-ghost" data-tpl-delete="${esc(tpl.id)}">Delete</button>`;
        const previewItems = (tpl.preview || [])
          .map((p) => {
            const layerBadge =
              p.layerId && p.layerId !== "global"
                ? `<span class="tpl-prev-layer">${esc(p.layerId)}</span>`
                : "";
            return `
              <div class="tpl-prev-item">
                <span class="tpl-prev-key">${esc(p.buttonLabel)}</span>
                ${layerBadge}
                <span class="tpl-prev-lbl">${esc(p.mappingLabel)}</span>
              </div>`;
          })
          .join("");

        return `
          <div class="tpl-card">
            <div class="tpl-card-head">
              <div>
                <div class="tpl-card-title-row">
                  <span class="tpl-card-name">${esc(tpl.name)}</span>
                  ${badge}
                </div>
              </div>
              <div class="tpl-card-actions">
                ${deleteBtn}
                <button type="button" class="btn btn-xs btn-primary" data-tpl-apply="${esc(tpl.id)}">
                  ${templateApplyMode === "merge" ? "Load (Keep Mine)" : "Replace With Template"}
                </button>
              </div>
            </div>
            <p class="tpl-card-desc">${esc(tpl.description)}</p>
            <div class="tpl-card-meta">
              <span>${tpl.mappingCount} mappings across ${(tpl.layerIds || []).length} layer(s)</span>
              ${tags}
            </div>
            <details class="tpl-preview-details">
              <summary>Preview all ${tpl.mappingCount} key mappings</summary>
              <div class="tpl-preview-grid">${previewItems}</div>
            </details>
          </div>`;
      })
      .join("");
  }

  function openTemplatesModal() {
    document.getElementById("tpl-modal-backdrop").classList.remove("hidden");
    loadTemplates();
  }

  function closeTemplatesModal() {
    document.getElementById("tpl-modal-backdrop").classList.add("hidden");
  }

  // =========================================================================
  // Record Mode Panel
  // =========================================================================

  function renderRecordDrawerVisibility() {
    const drawer = document.getElementById("record-drawer");
    const active = Boolean(store.state && store.state.recordMode);
    drawer.classList.toggle("hidden", !active);
    if (active) {
      renderRecordStream();
      updateRecordCaptureUI();
    }
  }

  function handleRecordHidEvent(event, button) {
    // Push to raw signal stream
    store.recStream.unshift({
      kind: event.kind,
      keyId: event.keyId,
      rawHex: event.rawHex || "",
      timestamp: event.timestamp || Date.now(),
    });
    if (store.recStream.length > 12) store.recStream.length = 12;
    renderRecordStream();

    // Update capture target on press, or if nothing captured yet
    if (event.kind === "press" || !store.recCapture) {
      const existing =
        button || (store.config && store.config.buttons && store.config.buttons[event.keyId]) || null;
      selectRecordTarget(event.keyId, event.rawHex || "", event.kind, existing);
    } else if (store.recCapture && store.recCapture.keyId === event.keyId) {
      // Update kind indicator (e.g. showing RELEASE when user lets go of switch/phone)
      // Preserve the non-zero press rawHex instead of overwriting with the all-zero release report
      store.recCapture.kind = event.kind;
      const kindBadge = document.getElementById("rec-kind-badge");
      kindBadge.textContent = event.kind.toUpperCase();
      kindBadge.className = `captured-kind-badge kind-${event.kind}`;
    }
  }

  function selectRecordTarget(keyId, rawHex, kind, existingButton) {
    store.recCapture = {
      keyId,
      rawHex: rawHex || (existingButton && existingButton.rawHex) || "",
      kind: kind || "press",
      isExisting: Boolean(existingButton),
    };

    const labelInput = document.getElementById("rec-input-label");
    const groupSelect = document.getElementById("rec-input-group");
    const cooldownInput = document.getElementById("rec-input-cooldown");
    const rollerGroupInput = document.getElementById("rec-input-rollergroup");
    const colorInput = document.getElementById("rec-input-color");

    if (existingButton) {
      labelInput.value = existingButton.label || "";
      setRecordType(existingButton.type || "button", false);
      groupSelect.value = existingButton.group || "other";
      cooldownInput.value = String(existingButton.cooldownMs ?? 0);
      rollerGroupInput.value = existingButton.rollerGroup || "";
      setSwatchColor("rec-swatches", colorInput, existingButton.color || "#ef4444");
    } else {
      labelInput.value = "";
      setRecordType("button", true);
      // Cycle palette color gently for newly recorded buttons
      const count = store.config && store.config.buttons ? Object.keys(store.config.buttons).length : 0;
      const nextColor = COMFY_PALETTE[count % COMFY_PALETTE.length].hex;
      setSwatchColor("rec-swatches", colorInput, nextColor);
      rollerGroupInput.value = "";
    }

    updateRecordCaptureUI();
    labelInput.focus();
    labelInput.select();
  }

  function setRecordType(type, applyCooldownDefault) {
    store.recType = type;
    const btns = document.querySelectorAll("#rec-type-group .seg-btn");
    for (const b of btns) {
      b.classList.toggle("active", b.dataset.type === type);
    }
    const rollerWrap = document.getElementById("rec-roller-group-wrap");
    rollerWrap.classList.toggle("hidden", type !== "roller");

    if (applyCooldownDefault) {
      const cdInput = document.getElementById("rec-input-cooldown");
      const current = Number(cdInput.value) || 0;
      if (type === "roller" && current === 0) {
        cdInput.value = "200";
      } else if (type !== "roller" && current === 200) {
        cdInput.value = "0";
      }
      const groupSelect = document.getElementById("rec-input-group");
      if (type === "roller") {
        groupSelect.value = "roller";
      } else if (type === "switch" && groupSelect.value === "roller") {
        groupSelect.value = "phone";
      }
    }
  }

  function updateRecordCaptureUI() {
    const waitingEl = document.getElementById("record-waiting");
    const capturedEl = document.getElementById("record-captured");
    const saveBtn = document.getElementById("btn-rec-save");
    const hintEl = document.getElementById("rec-form-hint");
    const jumpBtn = document.getElementById("btn-rec-jump-mapping");

    if (!store.recCapture) {
      waitingEl.classList.remove("hidden");
      capturedEl.classList.add("hidden");
      saveBtn.disabled = true;
      hintEl.textContent = "Press a key on the COMFY-5 first";
      return;
    }

    waitingEl.classList.add("hidden");
    capturedEl.classList.remove("hidden");
    saveBtn.disabled = false;

    const statusBadge = document.getElementById("rec-status-badge");
    const kindBadge = document.getElementById("rec-kind-badge");
    const keyIdEl = document.getElementById("rec-key-id");
    const rawHexEl = document.getElementById("rec-raw-hex");

    statusBadge.textContent = store.recCapture.isExisting ? "ALREADY RECORDED" : "NEW BUTTON";
    statusBadge.classList.toggle("is-existing", store.recCapture.isExisting);
    jumpBtn.classList.toggle("hidden", !store.recCapture.isExisting);

    kindBadge.textContent = (store.recCapture.kind || "press").toUpperCase();
    kindBadge.className = `captured-kind-badge kind-${store.recCapture.kind || "press"}`;

    keyIdEl.textContent = store.recCapture.keyId;
    rawHexEl.textContent = store.recCapture.rawHex || "-";

    hintEl.textContent = store.recCapture.isExisting
      ? "Saving updates this button's hardware properties (Record Mode stays active)"
      : "Press Enter to save and keep recording the next button";
  }

  function renderRecordStream() {
    const list = document.getElementById("record-stream-list");
    if (!store.recStream.length) {
      list.innerHTML = `<div class="stream-empty">No signals received yet</div>`;
      return;
    }
    list.innerHTML = store.recStream
      .map(
        (item, idx) => `
      <div class="stream-item" data-stream-idx="${idx}" title="Click to load ${esc(item.keyId)} into form">
        <span class="stream-kind ${esc(item.kind)}">${esc(item.kind.toUpperCase())}</span>
        <span class="stream-key">${esc(item.keyId)}</span>
        <span class="stream-hex">${esc(item.rawHex)}</span>
      </div>`
      )
      .join("");
  }

  // =========================================================================
  // Color Swatch Helpers
  // =========================================================================

  function buildSwatches(containerId, colorInputEl, initialColor) {
    const container = document.getElementById(containerId);
    container.innerHTML = COMFY_PALETTE.map(
      (c) =>
        `<button type="button" class="swatch-btn" data-color="${c.hex}" title="${esc(c.name)}" style="background:${c.hex}"></button>`
    ).join("");

    container.addEventListener("click", (e) => {
      const btn = e.target.closest(".swatch-btn");
      if (!btn) return;
      setSwatchColor(containerId, colorInputEl, btn.dataset.color);
    });

    colorInputEl.addEventListener("input", () => {
      highlightActiveSwatch(containerId, colorInputEl.value);
    });

    setSwatchColor(containerId, colorInputEl, initialColor);
  }

  function setSwatchColor(containerId, colorInputEl, hex) {
    const valid = safeColor(hex, "#3b82f6");
    colorInputEl.value = valid;
    highlightActiveSwatch(containerId, valid);
  }

  function highlightActiveSwatch(containerId, hex) {
    const lower = (hex || "").toLowerCase();
    const btns = document.querySelectorAll(`#${containerId} .swatch-btn`);
    for (const b of btns) {
      b.classList.toggle("active", b.dataset.color.toLowerCase() === lower);
    }
  }

  // =========================================================================
  // Render: Layer Bar & Meta Strip
  // =========================================================================

  function renderLayerBar() {
    if (!store.config) return;
    const tabsEl = document.getElementById("layer-tabs");
    const layers = getOrderedLayers();
    const effectiveId = store.state ? store.state.effectiveLayerId : null;
    const pinnedId = store.state ? store.state.pinnedLayerId : null;

    tabsEl.innerHTML = layers
      .map((layer) => {
        const isSelected = layer.id === store.selectedLayerId;
        const isEffective = layer.id === effectiveId;
        const isPinned = layer.id === pinnedId;
        const count = layer.mappings ? Object.keys(layer.mappings).length : 0;
        const dotColor = safeColor(layer.color, layer.id === "global" ? "#94a3b8" : "#3b82f6");

        return `
        <button
          type="button"
          class="layer-tab ${isSelected ? "selected" : ""}"
          role="tab"
          aria-selected="${isSelected}"
          data-layer-id="${esc(layer.id)}"
        >
          <span class="layer-tab-dot" style="background:${dotColor}"></span>
          <span>${esc(layer.name)}</span>
          ${isEffective ? `<span class="layer-tab-live" title="Currently active layer"></span>` : ""}
          ${isPinned ? `<span class="layer-tab-pin" title="Pinned">PIN</span>` : ""}
          <span class="layer-tab-count">${count}</span>
        </button>`;
      })
      .join("");

    // Layer toolbar buttons
    const pinBtn = document.getElementById("btn-layer-pin");
    const editBtn = document.getElementById("btn-layer-edit");
    const delBtn = document.getElementById("btn-layer-delete");
    const isSelectedPinned = pinnedId === store.selectedLayerId;
    const isGlobal = store.selectedLayerId === "global";

    pinBtn.classList.toggle("btn-pin-active", isSelectedPinned);
    pinBtn.textContent = isSelectedPinned ? "Pinned (Switch to Auto)" : "Pin Layer";
    editBtn.classList.toggle("hidden", isGlobal);
    delBtn.classList.toggle("hidden", isGlobal);

    // Layer meta strip
    const metaEl = document.getElementById("layer-meta-strip");
    const selectedLayer = getLayer(store.selectedLayerId);
    if (selectedLayer) {
      const mappingCount = selectedLayer.mappings ? Object.keys(selectedLayer.mappings).length : 0;
      const totalButtons = store.config.buttons ? Object.keys(store.config.buttons).length : 0;
      const bundleHtml = selectedLayer.bundleId
        ? `<span>Auto-activates on</span> <span class="layer-bundle-chip">${esc(selectedLayer.bundleId)}</span>`
        : selectedLayer.id === "global"
          ? `<span>Fallback layer &mdash; inherited by all app layers unless overridden</span>`
          : `<span>Manual / pinned layer (no bound app)</span>`;

      metaEl.innerHTML = `
        <div class="layer-meta-left">${bundleHtml}</div>
        <div>${mappingCount} / ${totalButtons} mapped</div>
      `;
    } else {
      metaEl.innerHTML = "";
    }
  }

  // =========================================================================
  // Render: Visual Button Pad (COMFY-5 Hardware Silhouette + Grid View)
  // =========================================================================

  let padViewMode = "hardware";

  const COMFY5_STANDARD_KEYS = new Set([
    "u0x04", "u0x1a", // phone up / down
    "u0x0d", "u0x0b", "u0x0a", "u0x09", "u0x07", // g1-g5
    "u0x1d", "u0x0c", // roller, hand
    "u0x08", "u0x1c", "u0x18", "u0x15", "u0x17", // center wheel: piano, horn, drum, flute, long-bottom
    "u0x12", "u0x0f", "u0x16", // sun, moon, cloud
    "u0x1b", "u0x06", "u0x19", "u0x05", "u0x11", "u0x0e", // bottom rainbow L->R: purple, orange, green, blue, yellow, red
  ]);

  function polarToXY(cx, cy, r, deg) {
    const rad = (deg * Math.PI) / 180;
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
  }

  function annularWedgePath(cx, cy, rIn, rOut, startDeg, endDeg) {
    const [x1, y1] = polarToXY(cx, cy, rOut, startDeg);
    const [x2, y2] = polarToXY(cx, cy, rOut, endDeg);
    const [x3, y3] = polarToXY(cx, cy, rIn, endDeg);
    const [x4, y4] = polarToXY(cx, cy, rIn, startDeg);
    const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
    return [
      `M ${x1.toFixed(1)} ${y1.toFixed(1)}`,
      `A ${rOut} ${rOut} 0 ${largeArc} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      `L ${x3.toFixed(1)} ${y3.toFixed(1)}`,
      `A ${rIn} ${rIn} 0 ${largeArc} 0 ${x4.toFixed(1)} ${y4.toFixed(1)}`,
      "Z",
    ].join(" ");
  }

  function truncLabel(text, maxLen) {
    if (!text) return "";
    const clean = String(text).trim();
    return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}\u2026` : clean;
  }

  function getButtonMappingInfo(keyId, selectedLayer, globalLayer) {
    const btn = (store.config && store.config.buttons && store.config.buttons[keyId]) || null;
    const directMap =
      selectedLayer && selectedLayer.mappings ? selectedLayer.mappings[keyId] : null;
    const inheritedMap =
      !directMap && store.selectedLayerId !== "global" && globalLayer && globalLayer.mappings
        ? globalLayer.mappings[keyId]
        : null;
    const effectiveMap = directMap || inheritedMap;
    const hasSound = Boolean(
      effectiveMap &&
        ((effectiveMap.sound && effectiveMap.sound.value) ||
          (effectiveMap.onRelease &&
            effectiveMap.onRelease.sound &&
            effectiveMap.onRelease.sound.value))
    );
    const shortAction = effectiveMap
      ? effectiveMap.label || summarizeAction(effectiveMap.action)
      : "Unmapped";
    const fullTooltip = effectiveMap
      ? `${btn ? btn.label : keyId} (${keyId})\n${directMap ? getLayerName(store.selectedLayerId) : "Global"}: ${shortAction}\n${summarizeAction(effectiveMap.action)}${hasSound ? ` \u266A ${effectiveMap.sound ? effectiveMap.sound.value : ""}` : ""}`
      : `${btn ? btn.label : keyId} (${keyId}) — Unmapped (click to assign)`;

    return {
      btn,
      isRecorded: Boolean(btn),
      isSelected: keyId === store.selectedKeyId,
      isOverride: Boolean(directMap && store.selectedLayerId !== "global"),
      isMapped: Boolean(effectiveMap),
      hasSound,
      shortAction,
      fullTooltip,
    };
  }

  function renderComfyHardwareSvg(selectedLayer, globalLayer) {
    const info = (keyId) => getButtonMappingInfo(keyId, selectedLayer, globalLayer);
    const cls = (m) =>
      `btn-tile comfy-key${m.isSelected ? " selected" : ""}${m.isOverride ? " is-override" : ""}${!m.isRecorded ? " is-unrecorded" : ""}`;

    const labelPill = (cx, cy, text, bg, fg, maxW, fontSize = 11.5) => {
      const display = truncLabel(text, Math.max(7, Math.floor(maxW / 6.7)));
      const w = Math.min(maxW, Math.max(46, display.length * (fontSize * 0.62) + 14));
      const h = fontSize + 9;
      return `
        <rect x="${(cx - w / 2).toFixed(1)}" y="${(cy - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(h / 2).toFixed(1)}" fill="${bg}" />
        <text x="${cx}" y="${(cy + fontSize * 0.34).toFixed(1)}" text-anchor="middle" fill="${fg}" font-size="${fontSize}" font-weight="700" font-family="system-ui, -apple-system, sans-serif">${esc(display)}</text>
      `;
    };

    const soundMark = (x, y, m) =>
      m.hasSound
        ? `<circle cx="${x}" cy="${y}" r="8.5" fill="#111827" stroke="#facc15" stroke-width="1.5" /><text x="${x}" y="${y + 3.5}" text-anchor="middle" fill="#facc15" font-size="10.5" font-weight="700">&#9834;</text>`
        : "";

    // Gather info for every physical Comfy-5 key
    const kPhoneUp = info("u0x04");
    const kPhoneDown = info("u0x1a");
    const kRoller = info("u0x1d");
    const kHand = info("u0x0c");

    const kPiano = info("u0x08");
    const kHorn = info("u0x1c");
    const kDrum = info("u0x18");
    const kFlute = info("u0x15");
    const kLongBot = info("u0x17");

    const kSun = info("u0x12");
    const kMoon = info("u0x0f");
    const kCloud = info("u0x16");

    // 5 round character keys along the left curve (top to bottom)
    const charKeys = [
      { keyId: "u0x0d", name: "g1", cx: 294, cy: 196, icon: "Snail" },
      { keyId: "u0x0b", name: "g2", cx: 266, cy: 264, icon: "Bear" },
      { keyId: "u0x0a", name: "g3", cx: 256, cy: 336, icon: "Dog" },
      { keyId: "u0x09", name: "g4", cx: 268, cy: 408, icon: "Elephant" },
      { keyId: "u0x07", name: "g5", cx: 298, cy: 474, icon: "Boy" },
    ];

    // 6 bottom rainbow color keys in exact Left -> Right physical order from photo
    const rainbowKeys = [
      { keyId: "u0x1b", name: "purple", x: 258, y: 554, rot: -10, fill: "#7c3aed", stroke: "#5b21b6", fg: "#ffffff" },
      { keyId: "u0x06", name: "orange", x: 350, y: 538, rot: -3, fill: "#f97316", stroke: "#c2410c", fg: "#ffffff" },
      { keyId: "u0x19", name: "green", x: 443, y: 538, rot: 4, fill: "#16a34a", stroke: "#15803d", fg: "#ffffff" },
      { keyId: "u0x05", name: "blue", x: 536, y: 552, rot: 9, fill: "#2563eb", stroke: "#1d4ed8", fg: "#ffffff" },
      { keyId: "u0x11", name: "yellow", x: 628, y: 568, rot: 6, fill: "#eab308", stroke: "#a16207", fg: "#111827" },
      { keyId: "u0x0e", name: "red", x: 720, y: 576, rot: 2, fill: "#dc2626", stroke: "#991b1b", fg: "#ffffff" },
    ];

    // Center wheel geometry (slightly raised for clean clearance above rainbow strip)
    const wCx = 534;
    const wCy = 326;
    const pPiano = annularWedgePath(wCx, wCy, 74, 162, -135, -45);
    const pFlute = annularWedgePath(wCx, wCy, 74, 162, -37, 37);
    const pLongBot = annularWedgePath(wCx, wCy, 74, 162, 45, 135);
    const pHorn = annularWedgePath(wCx, wCy, 74, 162, 143, 217);

    const charSvg = charKeys
      .map((c) => {
        const m = info(c.keyId);
        const btnLabel = (m.btn && m.btn.label) || c.name;
        return `
          <g class="${cls(m)}" data-key-id="${esc(c.keyId)}" role="button" tabindex="0">
            <title>${esc(m.fullTooltip)}</title>
            <circle class="comfy-key-shape" cx="${c.cx}" cy="${c.cy}" r="28" fill="url(#charGrad)" stroke="#0f766e" stroke-width="3" />
            <circle cx="${c.cx}" cy="${c.cy}" r="22" fill="#99f6e4" opacity="0.22" />
            <text x="${c.cx}" y="${c.cy - 6}" text-anchor="middle" fill="#0f172a" font-size="11" font-weight="800" font-family="ui-monospace, monospace">${esc(btnLabel)}</text>
            ${labelPill(c.cx, c.cy + 10, m.shortAction, "rgba(15,23,42,0.88)", "#f8fafc", 90, 9.5)}
            ${soundMark(c.cx + 21, c.cy - 20, m)}
          </g>
        `;
      })
      .join("");

    const rainbowSvg = rainbowKeys
      .map((rk, idx) => {
        const m = info(rk.keyId);
        const w = 84;
        const h = 50;
        const rx = rk.x + w / 2;
        const ry = rk.y + h / 2;
        return `
          <g transform="rotate(${rk.rot} ${rx} ${ry})">
            <g class="${cls(m)}" data-key-id="${esc(rk.keyId)}" role="button" tabindex="0">
              <title>${esc(m.fullTooltip)}</title>
              <rect class="comfy-key-shape" x="${rk.x}" y="${rk.y}" width="${w}" height="${h}" rx="9" fill="${rk.fill}" stroke="${rk.stroke}" stroke-width="2.5" />
              <rect x="${rk.x + 4}" y="${rk.y + 3}" width="${w - 8}" height="10" rx="5" fill="#ffffff" opacity="0.22" />
              <text x="${rx}" y="${rk.y + 17}" text-anchor="middle" fill="${rk.fg}" opacity="0.82" font-size="9.5" font-weight="700" font-family="ui-monospace, monospace">${idx + 1} · ${esc(rk.name.toUpperCase())}</text>
              <text x="${rx}" y="${rk.y + 36}" text-anchor="middle" fill="${rk.fg}" font-size="11.5" font-weight="800" font-family="system-ui, -apple-system, sans-serif">${esc(truncLabel(m.shortAction, 11))}</text>
              ${soundMark(rk.x + w - 6, rk.y + 6, m)}
            </g>
          </g>
        `;
      })
      .join("");

    return `
      <div class="comfy-stage">
        <div class="comfy-hardware-wrap">
          <svg class="comfy-svg" viewBox="0 0 960 660" xmlns="http://www.w3.org/2000/svg" aria-label="COMFY-5 Physical Keyboard Layout">
            <defs>
              <linearGradient id="shellGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#f3efe4" />
                <stop offset="55%" stop-color="#e5dfd1" />
                <stop offset="100%" stop-color="#cfc8b8" />
              </linearGradient>
              <linearGradient id="rollerGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#ef4444" />
                <stop offset="40%" stop-color="#dc2626" />
                <stop offset="100%" stop-color="#991b1b" />
              </linearGradient>
              <linearGradient id="phoneTopGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#3b82f6" />
                <stop offset="100%" stop-color="#1d4ed8" />
              </linearGradient>
              <linearGradient id="phoneBotGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#2dd4bf" />
                <stop offset="100%" stop-color="#0f766e" />
              </linearGradient>
              <linearGradient id="wheelYellowGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#fde047" />
                <stop offset="55%" stop-color="#f59e0b" />
                <stop offset="100%" stop-color="#d97706" />
              </linearGradient>
              <linearGradient id="wheelBotGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#fb923c" />
                <stop offset="100%" stop-color="#c2410c" />
              </linearGradient>
              <linearGradient id="charGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#5eead4" />
                <stop offset="100%" stop-color="#14b8a6" />
              </linearGradient>
              <linearGradient id="sunGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#fef08a" />
                <stop offset="100%" stop-color="#eab308" />
              </linearGradient>
              <linearGradient id="moonGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#60a5fa" />
                <stop offset="100%" stop-color="#1e40af" />
              </linearGradient>
              <linearGradient id="cloudGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#7dd3fc" />
                <stop offset="100%" stop-color="#0284c7" />
              </linearGradient>
            </defs>

            <!-- Molded COMFY-5 Sculpted Outer Shell (matching real contour) -->
            <path
              d="M 105 32
                 L 768 38
                 C 824 40 854 78 880 140
                 L 934 285
                 C 962 365 954 495 918 564
                 C 885 628 820 644 740 640
                 C 618 634 532 586 436 592
                 C 350 598 286 632 192 630
                 C 82 628 24 562 20 452
                 L 14 148
                 C 12 72 48 32 105 32 Z"
              fill="url(#shellGrad)"
              stroke="#a8a090"
              stroke-width="3"
            />
            <!-- Subtle inner rim highlight -->
            <path
              d="M 110 42 L 762 48 C 814 50 842 84 867 144 L 920 288 C 946 362 938 488 905 554 C 874 614 812 630 738 626 C 618 620 532 572 436 578 C 350 584 286 618 194 616 C 90 614 36 552 32 448 L 26 150 C 24 80 56 42 110 42 Z"
              fill="none"
              stroke="#ffffff"
              stroke-width="2"
              opacity="0.55"
            />

            <!-- Phone Cradle Recess -->
            <rect x="44" y="48" width="166" height="534" rx="82" fill="#c2baa9" stroke="#a69e8d" stroke-width="2" />
            <!-- Phone Antenna -->
            <rect x="108" y="8" width="24" height="56" rx="12" fill="#2563eb" stroke="#1e3a8a" stroke-width="2" />

            <!-- PHONE UP (Top Half of Blue Cordless Handset) -->
            <g class="${cls(kPhoneUp)}" data-key-id="u0x04" role="button" tabindex="0">
              <title>${esc(kPhoneUp.fullTooltip)}</title>
              <path
                class="comfy-key-shape"
                d="M 56 128 C 56 76 86 52 126 52 C 168 52 196 76 196 128 L 188 332 L 66 332 Z"
                fill="url(#phoneTopGrad)"
                stroke="#1e3a8a"
                stroke-width="3"
              />
              <!-- Iconic yellow Comfy circle badge -->
              <circle cx="126" cy="158" r="40" fill="#facc15" stroke="#ca8a04" stroke-width="2.5" />
              <text x="126" y="164" text-anchor="middle" fill="#dc2626" font-size="20" font-weight="900" font-family="system-ui, sans-serif">Comfy</text>
              <text x="126" y="232" text-anchor="middle" fill="#dbeafe" font-size="11" font-weight="800" font-family="ui-monospace, monospace">PHONE UP</text>
              ${labelPill(126, 260, kPhoneUp.shortAction, "rgba(15,23,42,0.88)", "#ffffff", 118, 11.5)}
              ${soundMark(180, 82, kPhoneUp)}
            </g>

            <!-- PHONE DOWN (Bottom Teal Grip of Handset) -->
            <g class="${cls(kPhoneDown)}" data-key-id="u0x1a" role="button" tabindex="0">
              <title>${esc(kPhoneDown.fullTooltip)}</title>
              <path
                class="comfy-key-shape"
                d="M 66 336 L 188 336 L 198 488 C 202 544 170 572 128 572 C 86 572 54 544 58 488 Z"
                fill="url(#phoneBotGrad)"
                stroke="#115e59"
                stroke-width="3"
              />
              <ellipse cx="128" cy="462" rx="46" ry="82" fill="#5eead4" opacity="0.22" />
              <text x="128" y="400" text-anchor="middle" fill="#ccfbf1" font-size="11" font-weight="800" font-family="ui-monospace, monospace">PHONE DOWN</text>
              ${labelPill(128, 430, kPhoneDown.shortAction, "rgba(15,23,42,0.88)", "#ffffff", 118, 11.5)}
              ${soundMark(180, 356, kPhoneDown)}
            </g>

            <!-- TOP ROLLER RECESS + RED RIBBED ROLLER -->
            <rect x="392" y="42" width="286" height="84" rx="22" fill="#bfb7a7" stroke="#9e9686" stroke-width="2" />
            <g class="${cls(kRoller)}" data-key-id="u0x1d" role="button" tabindex="0">
              <title>${esc(kRoller.fullTooltip)}</title>
              <rect class="comfy-key-shape" x="404" y="50" width="262" height="68" rx="18" fill="url(#rollerGrad)" stroke="#7f1d1d" stroke-width="3" />
              <line x1="420" y1="64" x2="650" y2="64" stroke="#fca5a5" stroke-width="2" opacity="0.35" />
              <line x1="420" y1="104" x2="650" y2="104" stroke="#450a0a" stroke-width="2" opacity="0.45" />
              <text x="535" y="74" text-anchor="middle" fill="#fecaca" font-size="10.5" font-weight="800" font-family="ui-monospace, monospace">ROLLER &#8635;</text>
              ${labelPill(535, 96, kRoller.shortAction, "rgba(15,23,42,0.88)", "#ffffff", 200, 12)}
              ${soundMark(654, 62, kRoller)}
            </g>

            <!-- TOP-RIGHT ORANGE HAND TRIANGLE BUTTON -->
            <g class="${cls(kHand)}" data-key-id="u0x0c" role="button" tabindex="0">
              <title>${esc(kHand.fullTooltip)}</title>
              <path
                class="comfy-key-shape"
                d="M 712 52 L 802 74 C 814 78 814 96 802 100 L 712 122 C 702 124 696 118 696 108 L 696 66 C 696 56 702 50 712 52 Z"
                fill="#fb923c"
                stroke="#c2410c"
                stroke-width="3"
              />
              <text x="744" y="80" text-anchor="middle" fill="#7c2d12" font-size="10.5" font-weight="800" font-family="ui-monospace, monospace">HAND</text>
              ${labelPill(746, 102, kHand.shortAction, "rgba(15,23,42,0.9)", "#ffffff", 112, 10.5)}
              ${soundMark(796, 62, kHand)}
            </g>

            <!-- LEFT 5 ROUND CHARACTER BUTTONS (g1-g5) -->
            ${charSvg}

            <!-- CENTER 5-PIECE CIRCULAR WHEEL FRAME -->
            <circle cx="${wCx}" cy="${wCy}" r="184" fill="#dbd4c4" stroke="#b9b1a0" stroke-width="2.5" />
            <circle cx="${wCx}" cy="${wCy}" r="176" fill="#ece7da" />

            <!-- Wheel Top: PIANO -->
            <g class="${cls(kPiano)}" data-key-id="u0x08" role="button" tabindex="0">
              <title>${esc(kPiano.fullTooltip)}</title>
              <path class="comfy-key-shape" d="${pPiano}" fill="url(#wheelYellowGrad)" stroke="#c2410c" stroke-width="3" stroke-linejoin="round" />
              <text x="${wCx}" y="${wCy - 126}" text-anchor="middle" fill="#7c2d12" font-size="11" font-weight="800" font-family="ui-monospace, monospace">PIANO</text>
              ${labelPill(wCx, wCy - 102, kPiano.shortAction, "rgba(15,23,42,0.9)", "#ffffff", 140, 12)}
              ${soundMark(wCx + 66, wCy - 124, kPiano)}
            </g>

            <!-- Wheel Left: HORN / TRUMPET -->
            <g class="${cls(kHorn)}" data-key-id="u0x1c" role="button" tabindex="0">
              <title>${esc(kHorn.fullTooltip)}</title>
              <path class="comfy-key-shape" d="${pHorn}" fill="url(#wheelYellowGrad)" stroke="#c2410c" stroke-width="3" stroke-linejoin="round" />
              <text x="${wCx - 122}" y="${wCy - 10}" text-anchor="middle" fill="#7c2d12" font-size="10.5" font-weight="800" font-family="ui-monospace, monospace">HORN</text>
              ${labelPill(wCx - 122, wCy + 12, kHorn.shortAction, "rgba(15,23,42,0.9)", "#ffffff", 94, 11)}
              ${soundMark(wCx - 142, wCy - 36, kHorn)}
            </g>

            <!-- Wheel Right: FLUTE -->
            <g class="${cls(kFlute)}" data-key-id="u0x15" role="button" tabindex="0">
              <title>${esc(kFlute.fullTooltip)}</title>
              <path class="comfy-key-shape" d="${pFlute}" fill="url(#wheelYellowGrad)" stroke="#c2410c" stroke-width="3" stroke-linejoin="round" />
              <text x="${wCx + 122}" y="${wCy - 10}" text-anchor="middle" fill="#7c2d12" font-size="10.5" font-weight="800" font-family="ui-monospace, monospace">FLUTE</text>
              ${labelPill(wCx + 122, wCy + 12, kFlute.shortAction, "rgba(15,23,42,0.9)", "#ffffff", 94, 11)}
              ${soundMark(wCx + 144, wCy - 36, kFlute)}
            </g>

            <!-- Wheel Bottom: LONG-BOTTOM -->
            <g class="${cls(kLongBot)}" data-key-id="u0x17" role="button" tabindex="0">
              <title>${esc(kLongBot.fullTooltip)}</title>
              <path class="comfy-key-shape" d="${pLongBot}" fill="url(#wheelBotGrad)" stroke="#9a3412" stroke-width="3" stroke-linejoin="round" />
              <text x="${wCx}" y="${wCy + 108}" text-anchor="middle" fill="#ffedd5" font-size="10.5" font-weight="800" font-family="ui-monospace, monospace">LONG-BOTTOM</text>
              ${labelPill(wCx, wCy + 132, kLongBot.shortAction, "rgba(15,23,42,0.9)", "#ffffff", 150, 12)}
              ${soundMark(wCx + 68, wCy + 126, kLongBot)}
            </g>

            <!-- Wheel Center Bullseye: DRUM -->
            <g class="${cls(kDrum)}" data-key-id="u0x18" role="button" tabindex="0">
              <title>${esc(kDrum.fullTooltip)}</title>
              <circle class="comfy-key-shape" cx="${wCx}" cy="${wCy}" r="62" fill="url(#wheelYellowGrad)" stroke="#c2410c" stroke-width="3.5" />
              <circle cx="${wCx}" cy="${wCy}" r="53" fill="none" stroke="#fef08a" stroke-width="1.5" opacity="0.65" />
              <text x="${wCx}" y="${wCy - 14}" text-anchor="middle" fill="#7c2d12" font-size="11" font-weight="800" font-family="ui-monospace, monospace">DRUM</text>
              ${labelPill(wCx, wCy + 10, kDrum.shortAction, "rgba(15,23,42,0.92)", "#ffffff", 112, 11.5)}
              ${soundMark(wCx + 42, wCy - 40, kDrum)}
            </g>

            <!-- RIGHT WEATHER OVALS: SUN / MOON / CLOUD -->
            <g transform="rotate(-24 794 242)">
              <g class="${cls(kSun)}" data-key-id="u0x12" role="button" tabindex="0">
                <title>${esc(kSun.fullTooltip)}</title>
                <ellipse class="comfy-key-shape" cx="794" cy="242" rx="68" ry="43" fill="url(#sunGrad)" stroke="#ca8a04" stroke-width="3.5" />
                <text x="794" y="230" text-anchor="middle" fill="#713f12" font-size="11" font-weight="800" font-family="ui-monospace, monospace">&#9728; SUN</text>
                ${labelPill(794, 254, kSun.shortAction, "rgba(15,23,42,0.9)", "#ffffff", 110, 11.5)}
                ${soundMark(846, 212, kSun)}
              </g>
            </g>

            <g transform="rotate(-4 834 364)">
              <g class="${cls(kMoon)}" data-key-id="u0x0f" role="button" tabindex="0">
                <title>${esc(kMoon.fullTooltip)}</title>
                <ellipse class="comfy-key-shape" cx="834" cy="364" rx="68" ry="43" fill="url(#moonGrad)" stroke="#1e3a8a" stroke-width="3.5" />
                <text x="834" y="352" text-anchor="middle" fill="#dbeafe" font-size="11" font-weight="800" font-family="ui-monospace, monospace">&#9790; MOON</text>
                ${labelPill(834, 376, kMoon.shortAction, "rgba(15,23,42,0.9)", "#ffffff", 110, 11.5)}
                ${soundMark(886, 334, kMoon)}
              </g>
            </g>

            <g transform="rotate(20 792 482)">
              <g class="${cls(kCloud)}" data-key-id="u0x16" role="button" tabindex="0">
                <title>${esc(kCloud.fullTooltip)}</title>
                <ellipse class="comfy-key-shape" cx="792" cy="482" rx="68" ry="43" fill="url(#cloudGrad)" stroke="#0369a1" stroke-width="3.5" />
                <text x="792" y="470" text-anchor="middle" fill="#e0f2fe" font-size="11" font-weight="800" font-family="ui-monospace, monospace">&#9729; CLOUD</text>
                ${labelPill(792, 494, kCloud.shortAction, "rgba(15,23,42,0.9)", "#ffffff", 110, 11.5)}
                ${soundMark(844, 452, kCloud)}
              </g>
            </g>

            <!-- Cute decorative orange star at bottom-right just like real Comfy-5 -->
            <polygon points="900,470 906,484 921,486 910,496 913,510 900,503 887,510 890,496 879,486 894,484" fill="#f59e0b" stroke="#b45309" stroke-width="1.5" opacity="0.9" />

            <!-- BOTTOM RAINBOW 6-STAGE PIPELINE KEYS (L -> R: purple -> orange -> green -> blue -> yellow -> red) -->
            ${rainbowSvg}
          </svg>
        </div>

        <div class="comfy-zone-legend">
          <div class="comfy-legend-chip"><span class="comfy-legend-dot" style="background:#8b5cf6"></span><span><strong>Bottom Strip (L&rarr;R):</strong> Plan &rarr; Merge</span></div>
          <div class="comfy-legend-chip"><span class="comfy-legend-dot" style="background:#f59e0b"></span><span><strong>Center Wheel:</strong> App Switcher + Go</span></div>
          <div class="comfy-legend-chip"><span class="comfy-legend-dot" style="background:#eab308"></span><span><strong>Right Ovals:</strong> Approve / Stop / Fix</span></div>
          <div class="comfy-legend-chip"><span class="comfy-legend-dot" style="background:#14b8a6"></span><span><strong>Left Phone + g1–g5:</strong> Session &amp; Git</span></div>
        </div>
      </div>
    `;
  }

  function renderButtonPad() {
    const container = document.getElementById("button-pad-container");
    if (!store.config) {
      container.innerHTML = `<div class="pad-empty-state"><p>Loading Compy configuration...</p></div>`;
      return;
    }

    const buttonsObj = store.config.buttons || {};
    const allButtons = Object.values(buttonsObj);

    if (allButtons.length === 0) {
      container.innerHTML = `
        <div class="pad-empty-state">
          <div class="empty-comfy-art" aria-hidden="true">
            <span class="art-key art-k1"></span>
            <span class="art-key art-k2"></span>
            <span class="art-key art-k3"></span>
            <span class="art-key art-k4"></span>
            <span class="art-key art-k5"></span>
          </div>
          <h2>No Comfy Buttons Recorded Yet</h2>
          <p>Turn on Record Mode and press any physical key, piano note, character, phone handset, or roller on your COMFY-5 to build your control surface.</p>
          <button type="button" class="btn btn-primary" id="btn-empty-start-record">
            Start Recording Comfy Keys
          </button>
        </div>
      `;
      const cta = document.getElementById("btn-empty-start-record");
      if (cta) {
        cta.addEventListener("click", () => toggleRecordMode(true));
      }
      return;
    }

    const selectedLayer = getLayer(store.selectedLayerId);
    const globalLayer = getLayer("global");

    if (padViewMode === "hardware") {
      const hardwareHtml = renderComfyHardwareSvg(selectedLayer, globalLayer);
      const extraButtons = allButtons.filter((b) => !COMFY5_STANDARD_KEYS.has(b.keyId));
      if (extraButtons.length === 0) {
        container.innerHTML = hardwareHtml;
        return;
      }
      const extraTiles = extraButtons
        .map((btn) => {
          const m = getButtonMappingInfo(btn.keyId, selectedLayer, globalLayer);
          const accent = safeColor(btn.color, "#3b82f6");
          return `
            <button type="button" class="btn-tile ${m.isSelected ? "selected" : ""}" data-key-id="${esc(btn.keyId)}" style="--tile-accent: ${accent}">
              <span class="tile-accent-bar"></span>
              <div class="tile-top"><span class="tile-label">${esc(btn.label || btn.keyId)}</span></div>
              <div class="tile-mapping ${m.isMapped ? "is-direct" : "is-unmapped"}">${esc(m.shortAction)}</div>
            </button>`;
        })
        .join("");
      container.innerHTML = `${hardwareHtml}<div class="pad-group comfy-extra-keys"><div class="pad-group-header"><span class="pad-group-title">Additional Recorded Keys</span><span class="pad-group-count">${extraButtons.length}</span></div><div class="pad-grid">${extraTiles}</div></div>`;
      return;
    }

    // Bucket buttons by group
    const grouped = new Map();
    for (const g of GROUP_ORDER) grouped.set(g.id, []);
    for (const btn of allButtons) {
      const gid = grouped.has(btn.group) ? btn.group : "other";
      grouped.get(gid).push(btn);
    }

    const htmlParts = [];
    for (const g of GROUP_ORDER) {
      const list = grouped.get(g.id);
      if (!list || list.length === 0) continue;

      list.sort((a, b) => (a.label || a.keyId).localeCompare(b.label || b.keyId));

      const tilesHtml = list
        .map((btn) => {
          const isSelected = btn.keyId === store.selectedKeyId;
          const accent = safeColor(btn.color, "#3b82f6");
          const directMap =
            selectedLayer && selectedLayer.mappings ? selectedLayer.mappings[btn.keyId] : null;
          const inheritedMap =
            !directMap && store.selectedLayerId !== "global" && globalLayer && globalLayer.mappings
              ? globalLayer.mappings[btn.keyId]
              : null;

          const effectiveMap = directMap || inheritedMap;
          const hasSound = Boolean(
            effectiveMap &&
              ((effectiveMap.sound && effectiveMap.sound.value) ||
                (effectiveMap.onRelease &&
                  effectiveMap.onRelease.sound &&
                  effectiveMap.onRelease.sound.value))
          );

          let typeBadgeHtml = "";
          if (btn.type === "switch") {
            typeBadgeHtml = `<span class="tile-type-badge type-switch" title="Switch (Press + Release)">SW</span>`;
          } else if (btn.type === "roller") {
            typeBadgeHtml = `<span class="tile-type-badge type-roller" title="Roller (${btn.cooldownMs || 0}ms cooldown)">ROL</span>`;
          }

          const soundHtml = hasSound
            ? `<span class="tile-sound-badge" title="Sound effect attached">&#9834;</span>`
            : "";

          let mappingHtml = `<div class="tile-mapping is-unmapped">Unmapped</div>`;
          if (directMap) {
            const text = directMap.label || summarizeAction(directMap.action);
            mappingHtml = `<div class="tile-mapping is-direct" title="${esc(summarizeAction(directMap.action))}">${esc(text)}</div>`;
          } else if (inheritedMap) {
            const text = inheritedMap.label || summarizeAction(inheritedMap.action);
            mappingHtml = `<div class="tile-mapping is-inherited" title="Inherited from Global: ${esc(summarizeAction(inheritedMap.action))}"><span class="inherit-tag">Global:</span>${esc(text)}</div>`;
          }

          return `
          <button
            type="button"
            class="btn-tile ${isSelected ? "selected" : ""}"
            data-key-id="${esc(btn.keyId)}"
            style="--tile-accent:${accent}"
          >
            <div class="tile-top">
              <span class="tile-label">${esc(btn.label || btn.keyId)}</span>
              <span class="tile-badges">${typeBadgeHtml}${soundHtml}</span>
            </div>
            <div class="tile-meta">
              <span class="tile-keyid">${esc(btn.keyId)}</span>
              ${btn.rollerGroup ? `<span class="tile-keyid">${esc(btn.rollerGroup)}</span>` : ""}
            </div>
            ${mappingHtml}
          </button>`;
        })
        .join("");

      htmlParts.push(`
        <div class="pad-group">
          <div class="pad-group-header">
            <span class="pad-group-title">${esc(g.label)}</span>
            <span class="pad-group-line"></span>
            <span class="pad-group-count">${list.length}</span>
          </div>
          <div class="pad-grid">${tilesHtml}</div>
        </div>
      `);
    }

    container.innerHTML = htmlParts.join("");
  }

  // =========================================================================
  // Inspector & Mapping Draft State
  // =========================================================================

  function createEmptyDraft(button) {
    return {
      label: "",
      action: defaultActionForType("hotkey"),
      sound: null,
      releaseEnabled: false,
      onRelease: {
        action: defaultActionForType("hotkey"),
        sound: null,
      },
      _isNewForLayer: true,
    };
  }

  function loadInspectorDraft() {
    store.mappingDirty = false;
    hideTestResult();

    if (!store.selectedKeyId || !store.config || !store.config.buttons[store.selectedKeyId]) {
      store.mappingDraft = null;
      return;
    }

    const btn = store.config.buttons[store.selectedKeyId];
    const selectedLayer = getLayer(store.selectedLayerId);
    const globalLayer = getLayer("global");

    const directMap =
      selectedLayer && selectedLayer.mappings ? selectedLayer.mappings[store.selectedKeyId] : null;
    const inheritedMap =
      !directMap && store.selectedLayerId !== "global" && globalLayer && globalLayer.mappings
        ? globalLayer.mappings[store.selectedKeyId]
        : null;

    const source = directMap || inheritedMap;
    if (source) {
      store.mappingDraft = {
        label: source.label || "",
        action: deepClone(source.action || defaultActionForType("hotkey")),
        sound: source.sound ? deepClone(source.sound) : null,
        releaseEnabled: Boolean(source.onRelease && source.onRelease.action),
        onRelease: source.onRelease && source.onRelease.action
          ? {
              action: deepClone(source.onRelease.action),
              sound: source.onRelease.sound ? deepClone(source.onRelease.sound) : null,
            }
          : {
              action: defaultActionForType("hotkey"),
              sound: null,
            },
        _isNewForLayer: !directMap,
      };
    } else {
      store.mappingDraft = createEmptyDraft(btn);
    }
  }

  function markDraftDirty() {
    store.mappingDirty = true;
    const badge = document.getElementById("mapping-dirty-badge");
    if (badge) badge.classList.remove("hidden");
  }

  function renderInspectorHeaderAndContext() {
    if (!store.selectedKeyId || !store.config) return;
    const btn = store.config.buttons[store.selectedKeyId];
    if (!btn) return;

    const accent = safeColor(btn.color, "#3b82f6");
    const headerEl = document.getElementById("insp-header");
    headerEl.innerHTML = `
      <div class="insp-btn-identity">
        <span class="insp-color-pill" style="background:${accent}"></span>
        <div>
          <div class="insp-btn-title">${esc(btn.label || btn.keyId)}</div>
          <div class="insp-btn-sub">
            <code>${esc(btn.keyId)}</code>
            <span>&middot;</span>
            <span>${esc(btn.type)}</span>
            <span>&middot;</span>
            <span>${esc(btn.group)}</span>
            ${btn.cooldownMs ? `<span>&middot; ${btn.cooldownMs}ms</span>` : ""}
          </div>
        </div>
      </div>
      <button type="button" class="btn btn-xs btn-ghost" id="btn-toggle-hw-edit">
        ${store.hwEditOpen ? "Close" : "Edit Hardware"}
      </button>
    `;

    document.getElementById("btn-toggle-hw-edit").addEventListener("click", () => {
      store.hwEditOpen = !store.hwEditOpen;
      renderHardwareEditForm();
      renderInspectorHeaderAndContext();
    });

    // Layer context banner
    const selectedLayer = getLayer(store.selectedLayerId);
    const globalLayer = getLayer("global");
    const hasDirect = Boolean(selectedLayer && selectedLayer.mappings && selectedLayer.mappings[btn.keyId]);
    const hasInherited = Boolean(
      !hasDirect && store.selectedLayerId !== "global" && globalLayer && globalLayer.mappings && globalLayer.mappings[btn.keyId]
    );

    const ctxEl = document.getElementById("insp-layer-context");
    ctxEl.className = "insp-layer-context";
    if (hasDirect) {
      ctxEl.classList.add("is-override");
      ctxEl.innerHTML = `
        <span>Editing mapping in <strong>${esc(getLayerName(store.selectedLayerId))}</strong></span>
        <span class="ctx-tag direct">${store.selectedLayerId === "global" ? "Global" : "Override"}</span>
      `;
    } else if (hasInherited) {
      ctxEl.classList.add("is-inherit");
      ctxEl.innerHTML = `
        <span>Inheriting from <strong>Global</strong> &mdash; save to override in <strong>${esc(getLayerName(store.selectedLayerId))}</strong></span>
        <span class="ctx-tag inherit">Inherited</span>
      `;
    } else {
      ctxEl.innerHTML = `
        <span>No mapping in <strong>${esc(getLayerName(store.selectedLayerId))}</strong> yet</span>
        <span class="ctx-tag none">Unmapped</span>
      `;
    }

    const clearBtn = document.getElementById("btn-map-clear");
    clearBtn.disabled = !hasDirect;
    clearBtn.textContent = store.selectedLayerId === "global" ? "Remove Mapping" : "Clear Override";
  }

  function renderHardwareEditForm() {
    const form = document.getElementById("hw-edit-form");
    if (!store.hwEditOpen || !store.selectedKeyId || !store.config) {
      form.classList.add("hidden");
      return;
    }
    const btn = store.config.buttons[store.selectedKeyId];
    if (!btn) {
      form.classList.add("hidden");
      return;
    }
    form.classList.remove("hidden");
    document.getElementById("hw-label").value = btn.label || "";
    document.getElementById("hw-type").value = btn.type || "button";
    document.getElementById("hw-group").value = btn.group || "other";
    document.getElementById("hw-cooldown").value = String(btn.cooldownMs ?? 0);
    document.getElementById("hw-rollergroup").value = btn.rollerGroup || "";
    setSwatchColor("hw-swatches", document.getElementById("hw-color"), btn.color || "#3b82f6");
  }

  function renderInspector() {
    const emptyEl = document.getElementById("inspector-empty");
    const contentEl = document.getElementById("inspector-content");

    if (!store.selectedKeyId || !store.config || !store.config.buttons[store.selectedKeyId] || !store.mappingDraft) {
      emptyEl.classList.remove("hidden");
      contentEl.classList.add("hidden");
      return;
    }

    emptyEl.classList.add("hidden");
    contentEl.classList.remove("hidden");

    const btn = store.config.buttons[store.selectedKeyId];
    renderInspectorHeaderAndContext();
    renderHardwareEditForm();

    // Dirty badge
    document.getElementById("mapping-dirty-badge").classList.toggle("hidden", !store.mappingDirty);

    // Mapping label
    const mapLabelInput = document.getElementById("map-label-input");
    mapLabelInput.value = store.mappingDraft.label || "";

    // Primary Action Editor
    const primaryActionEl = document.getElementById("primary-action-editor");
    renderActionEditor(primaryActionEl, store.mappingDraft.action, {
      allowSequence: true,
      onChange: (nextAction) => {
        store.mappingDraft.action = nextAction;
        markDraftDirty();
      },
    });

    // Primary Sound Editor
    const primarySoundEl = document.getElementById("primary-sound-editor");
    renderSoundEditor(primarySoundEl, store.mappingDraft.sound, (nextSound) => {
      store.mappingDraft.sound = nextSound;
      markDraftDirty();
    });

    // Release section (highlighted for switches)
    const releaseSection = document.getElementById("release-section");
    const switchBadge = document.getElementById("release-switch-badge");
    const releaseCheckbox = document.getElementById("release-enabled-checkbox");
    const releaseBody = document.getElementById("release-body");
    const testReleaseBtn = document.getElementById("btn-test-release");

    const isSwitch = btn.type === "switch";
    releaseSection.classList.toggle("is-switch-highlight", isSwitch);
    switchBadge.classList.toggle("hidden", !isSwitch);

    releaseCheckbox.checked = Boolean(store.mappingDraft.releaseEnabled);
    releaseBody.classList.toggle("hidden", !store.mappingDraft.releaseEnabled);
    testReleaseBtn.classList.toggle("hidden", !store.mappingDraft.releaseEnabled);

    if (store.mappingDraft.releaseEnabled) {
      renderActionEditor(document.getElementById("release-action-editor"), store.mappingDraft.onRelease.action, {
        allowSequence: true,
        onChange: (nextAction) => {
          store.mappingDraft.onRelease.action = nextAction;
          markDraftDirty();
        },
      });
      renderSoundEditor(
        document.getElementById("release-sound-editor"),
        store.mappingDraft.onRelease.sound,
        (nextSound) => {
          store.mappingDraft.onRelease.sound = nextSound;
          markDraftDirty();
        }
      );
    }
  }

  // =========================================================================
  // Reusable Action Editor (Supports all 6 Action types!)
  // =========================================================================

  function renderActionEditor(container, action, options = {}) {
    const allowSequence = options.allowSequence !== false;
    const onChange = options.onChange || (() => {});
    const types = allowSequence
      ? ACTION_TYPES
      : ACTION_TYPES.filter((t) => t.id !== "sequence");

    container.innerHTML = "";
    const box = document.createElement("div");
    box.className = "action-editor-box";

    // Type selector
    const typeField = document.createElement("div");
    typeField.className = "field";
    const typeLabel = document.createElement("label");
    typeLabel.textContent = "Action Type";
    const typeSelect = document.createElement("select");
    for (const t of types) {
      const opt = document.createElement("option");
      opt.value = t.id;
      opt.textContent = t.label;
      if (action.type === t.id) opt.selected = true;
      typeSelect.appendChild(opt);
    }
    typeSelect.addEventListener("change", () => {
      const next = defaultActionForType(typeSelect.value);
      onChange(next);
      renderActionEditor(container, next, options);
    });
    typeField.appendChild(typeLabel);
    typeField.appendChild(typeSelect);
    box.appendChild(typeField);

    // Type-specific fields
    const body = document.createElement("div");
    body.className = "action-type-fields";

    if (action.type === "hotkey") {
      renderHotkeyFields(body, action, onChange);
    } else if (action.type === "prompt") {
      renderPromptFields(body, action, onChange);
    } else if (action.type === "focus_app") {
      renderFocusAppFields(body, action, onChange);
    } else if (action.type === "grokbot_agent") {
      renderGrokBotAgentFields(body, action, onChange);
    } else if (action.type === "switch_layer") {
      renderSwitchLayerFields(body, action, onChange, () =>
        renderActionEditor(container, action, options)
      );
    } else if (action.type === "shell") {
      renderShellFields(body, action, onChange);
    } else if (action.type === "sequence") {
      renderSequenceFields(body, action, onChange, () =>
        renderActionEditor(container, action, options)
      );
    }

    box.appendChild(body);
    container.appendChild(box);
  }

  function renderGrokBotAgentFields(container, action, onChange) {
    const idField = document.createElement("div");
    idField.className = "field";
    idField.style.marginBottom = "9px";

    const idLbl = document.createElement("label");
    idLbl.textContent = "Grok Bot Agent ID or Link";

    const idInput = document.createElement("input");
    idInput.type = "text";
    idInput.className = "mono-input";
    idInput.placeholder = "Paste agent ID, https://x.ai/bot/agent/<id>, or grokbot://app/v1/agent?id=<id>";
    idInput.value = action.agentId || "";
    idInput.addEventListener("input", () => {
      action.agentId = idInput.value.trim();
      onChange(action);
    });

    const tip = document.createElement("div");
    tip.className = "field-hint";
    tip.style.fontSize = "11px";
    tip.style.color = "var(--text-muted)";
    tip.style.marginTop = "4px";
    tip.textContent =
      "Tip: In Grok Bot, copy any bot's link (https://x.ai/bot/agent/<id>) or paste its ID directly. Opens via grokbot://app/v1/agent?id=...";

    idField.appendChild(idLbl);
    idField.appendChild(idInput);
    idField.appendChild(tip);
    container.appendChild(idField);

    const promptField = document.createElement("div");
    promptField.className = "field";

    const pLbl = document.createElement("label");
    pLbl.textContent = "Optional Prompt to Open With";

    const pArea = document.createElement("textarea");
    pArea.rows = 2;
    pArea.placeholder = "Leave blank to just switch to this bot, or enter a prompt to send to it via grokbot://app/v1/prompt";
    pArea.value = action.prompt || "";
    pArea.addEventListener("input", () => {
      action.prompt = pArea.value;
      onChange(action);
    });

    promptField.appendChild(pLbl);
    promptField.appendChild(pArea);
    container.appendChild(promptField);
  }

  function renderHotkeyFields(container, action, onChange) {
    const keyField = document.createElement("div");
    keyField.className = "field";
    keyField.style.marginBottom = "9px";

    const keyLabel = document.createElement("label");
    keyLabel.textContent = "Key";
    const listId = `keys-dl-${Math.random().toString(36).slice(2, 8)}`;
    const keyInput = document.createElement("input");
    keyInput.type = "text";
    keyInput.className = "mono-input";
    keyInput.setAttribute("list", listId);
    keyInput.placeholder = "enter, esc, n, l, space, f1...";
    keyInput.value = action.key || "";

    const dl = document.createElement("datalist");
    dl.id = listId;
    for (const k of COMMON_KEYS) {
      const opt = document.createElement("option");
      opt.value = k;
      dl.appendChild(opt);
    }

    keyInput.addEventListener("input", () => {
      action.key = keyInput.value.trim().toLowerCase();
      onChange(action);
    });

    keyField.appendChild(keyLabel);
    keyField.appendChild(keyInput);
    keyField.appendChild(dl);
    container.appendChild(keyField);

    // Modifiers
    const modField = document.createElement("div");
    modField.className = "field";
    const modLabel = document.createElement("label");
    modLabel.textContent = "Modifiers";
    const pills = document.createElement("div");
    pills.className = "mod-pills";

    const activeMods = new Set(Array.isArray(action.modifiers) ? action.modifiers : []);
    for (const m of MODIFIERS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `mod-pill ${activeMods.has(m.id) ? "active" : ""}`;
      btn.textContent = `${m.symbol} ${m.label}`;
      btn.addEventListener("click", () => {
        if (activeMods.has(m.id)) {
          activeMods.delete(m.id);
          btn.classList.remove("active");
        } else {
          activeMods.add(m.id);
          btn.classList.add("active");
        }
        action.modifiers = MODIFIERS.map((x) => x.id).filter((id) => activeMods.has(id));
        onChange(action);
      });
      pills.appendChild(btn);
    }

    modField.appendChild(modLabel);
    modField.appendChild(pills);
    container.appendChild(modField);

    // Press Mode (Tap / Hold Down / Release — ideal for push-to-talk voice hotkeys!)
    const modeField = document.createElement("div");
    modeField.className = "field";
    modeField.style.marginTop = "9px";
    const modeLabel = document.createElement("label");
    modeLabel.textContent = "Press Mode";
    const modeSel = document.createElement("select");
    const modes = [
      { id: "tap", label: "Tap (press & release immediately)" },
      { id: "hold", label: "Hold Down (keep key held — e.g. Phone Up for voice)" },
      { id: "release", label: "Release (let go of held key — e.g. Phone Down)" },
    ];
    const currentMode = action.mode || "tap";
    for (const m of modes) {
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent = m.label;
      if (currentMode === m.id) opt.selected = true;
      modeSel.appendChild(opt);
    }
    modeSel.addEventListener("change", () => {
      action.mode = modeSel.value;
      onChange(action);
    });
    modeField.appendChild(modeLabel);
    modeField.appendChild(modeSel);
    container.appendChild(modeField);
  }

  function renderPromptFields(container, action, onChange) {
    const field = document.createElement("div");
    field.className = "field";
    field.style.marginBottom = "8px";

    const lbl = document.createElement("label");
    lbl.textContent = "Prompt Text (pasted clipboard-safely)";
    const ta = document.createElement("textarea");
    ta.placeholder = "e.g. Run tests and fix any failures";
    ta.value = action.text || "";
    ta.addEventListener("input", () => {
      action.text = ta.value;
      onChange(action);
    });

    field.appendChild(lbl);
    field.appendChild(ta);
    container.appendChild(field);

    const checkLbl = document.createElement("label");
    checkLbl.className = "checkbox-label";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = action.pressEnter !== false;
    cb.addEventListener("change", () => {
      action.pressEnter = cb.checked;
      onChange(action);
    });
    const span = document.createElement("span");
    span.textContent = "Press Enter automatically after pasting";
    checkLbl.appendChild(cb);
    checkLbl.appendChild(span);
    container.appendChild(checkLbl);
  }

  function renderFocusAppFields(container, action, onChange) {
    const grid = document.createElement("div");
    grid.className = "action-fields-grid";

    // Installed Application Dropdown (human names, zero bundle ID memorization)
    const appField = document.createElement("div");
    appField.className = "field";
    const appLbl = document.createElement("label");
    appLbl.textContent = "Application";

    const appRow = document.createElement("div");
    appRow.className = "sound-controls-row";
    const appSel = document.createElement("select");
    const matched = populateAppSelectOptions(appSel, action.bundleId || "");

    const refreshBtn = document.createElement("button");
    refreshBtn.type = "button";
    refreshBtn.className = "btn btn-xs btn-ghost";
    refreshBtn.title = "Rescan installed macOS apps";
    refreshBtn.textContent = "\u21BB";
    refreshBtn.addEventListener("click", async () => {
      refreshBtn.disabled = true;
      await loadInstalledApps(true);
      populateAppSelectOptions(appSel, action.bundleId || "");
      refreshBtn.disabled = false;
      showToast(`Found ${installedAppsCache.length} installed Mac apps`, "info");
    });

    appRow.appendChild(appSel);
    appRow.appendChild(refreshBtn);
    appField.appendChild(appLbl);
    appField.appendChild(appRow);
    grid.appendChild(appField);

    // Optional pinLayerId selector
    const pinField = document.createElement("div");
    pinField.className = "field";
    const pinLbl = document.createElement("label");
    pinLbl.textContent = "Also Pin Layer";
    const pinSel = document.createElement("select");
    const noneOpt = document.createElement("option");
    noneOpt.value = "";
    noneOpt.textContent = "Don't pin (Auto)";
    pinSel.appendChild(noneOpt);
    for (const l of getOrderedLayers()) {
      const opt = document.createElement("option");
      opt.value = l.id;
      opt.textContent = l.name;
      if (action.pinLayerId === l.id) opt.selected = true;
      pinSel.appendChild(opt);
    }
    pinSel.addEventListener("change", () => {
      action.pinLayerId = pinSel.value || null;
      onChange(action);
    });
    pinField.appendChild(pinLbl);
    pinField.appendChild(pinSel);
    grid.appendChild(pinField);

    // Custom app name or bundle ID (only shown when "Other..." is picked)
    const customField = document.createElement("div");
    customField.className = `field field-span-2${matched ? " hidden" : ""}`;
    const customLbl = document.createElement("label");
    customLbl.textContent = "App Name or Bundle ID";
    const customInput = document.createElement("input");
    customInput.type = "text";
    customInput.placeholder = "e.g. Slack, Spotify, Arc, or com.apple.Terminal";
    customInput.value = action.bundleId || "";

    appSel.addEventListener("change", () => {
      if (appSel.value !== "__custom__") {
        customField.classList.add("hidden");
        customInput.value = appSel.value;
        action.bundleId = appSel.value;
        onChange(action);
      } else {
        customField.classList.remove("hidden");
        customInput.focus();
      }
    });

    customInput.addEventListener("input", () => {
      action.bundleId = customInput.value.trim();
      onChange(action);
    });

    customField.appendChild(customLbl);
    customField.appendChild(customInput);
    grid.appendChild(customField);

    container.appendChild(grid);
  }

  function renderSwitchLayerFields(container, action, onChange, rerender) {
    const modeField = document.createElement("div");
    modeField.className = "field";
    modeField.style.marginBottom = "9px";

    const modeLbl = document.createElement("label");
    modeLbl.textContent = "Layer Mode";
    const modeSel = document.createElement("select");
    const modes = [
      { id: "pin", label: "Pin Specific Layer" },
      { id: "auto", label: "Return to Auto (Follow Frontmost App)" },
      { id: "cycle", label: "Cycle Through Selected Layers" },
    ];
    for (const m of modes) {
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent = m.label;
      if (action.mode === m.id) opt.selected = true;
      modeSel.appendChild(opt);
    }

    modeSel.addEventListener("change", () => {
      action.mode = modeSel.value;
      if (action.mode === "pin" && !action.layerId) {
        const layers = getOrderedLayers();
        action.layerId = layers[0] ? layers[0].id : "global";
      }
      if (action.mode === "cycle" && (!Array.isArray(action.cycleLayers) || !action.cycleLayers.length)) {
        action.cycleLayers = getOrderedLayers()
          .filter((l) => l.id !== "global")
          .map((l) => l.id);
      }
      onChange(action);
      rerender();
    });

    modeField.appendChild(modeLbl);
    modeField.appendChild(modeSel);
    container.appendChild(modeField);

    if (action.mode === "pin") {
      const layerField = document.createElement("div");
      layerField.className = "field";
      const lbl = document.createElement("label");
      lbl.textContent = "Target Layer";
      const sel = document.createElement("select");
      for (const l of getOrderedLayers()) {
        const opt = document.createElement("option");
        opt.value = l.id;
        opt.textContent = l.name;
        if (action.layerId === l.id) opt.selected = true;
        sel.appendChild(opt);
      }
      if (!action.layerId && sel.value) {
        action.layerId = sel.value;
      }
      sel.addEventListener("change", () => {
        action.layerId = sel.value;
        onChange(action);
      });
      layerField.appendChild(lbl);
      layerField.appendChild(sel);
      container.appendChild(layerField);
    } else if (action.mode === "cycle") {
      const cycleField = document.createElement("div");
      cycleField.className = "field";
      const lbl = document.createElement("label");
      lbl.textContent = "Layers to Cycle (in order)";
      const list = document.createElement("div");
      list.className = "cycle-layers-list";

      const chosen = new Set(Array.isArray(action.cycleLayers) ? action.cycleLayers : []);
      const layers = getOrderedLayers();

      for (const l of layers) {
        const chip = document.createElement("label");
        chip.className = "cycle-layer-check";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = chosen.has(l.id);
        cb.addEventListener("change", () => {
          if (cb.checked) chosen.add(l.id);
          else chosen.delete(l.id);
          action.cycleLayers = layers.map((x) => x.id).filter((id) => chosen.has(id));
          onChange(action);
        });
        const sp = document.createElement("span");
        sp.textContent = l.name;
        chip.appendChild(cb);
        chip.appendChild(sp);
        list.appendChild(chip);
      }

      cycleField.appendChild(lbl);
      cycleField.appendChild(list);
      container.appendChild(cycleField);
    }
  }

  function renderShellFields(container, action, onChange) {
    const cmdField = document.createElement("div");
    cmdField.className = "field";
    cmdField.style.marginBottom = "8px";

    const cmdLbl = document.createElement("label");
    cmdLbl.textContent = "Shell Command (/bin/zsh -lc)";
    const ta = document.createElement("textarea");
    ta.className = "mono-input";
    ta.placeholder = "e.g. git status -s || osascript -e '...'";
    ta.value = action.command || "";
    ta.addEventListener("input", () => {
      action.command = ta.value;
      onChange(action);
    });
    cmdField.appendChild(cmdLbl);
    cmdField.appendChild(ta);
    container.appendChild(cmdField);

    const cwdField = document.createElement("div");
    cwdField.className = "field";
    const cwdLbl = document.createElement("label");
    cwdLbl.textContent = "Working Directory (optional)";
    const cwdInput = document.createElement("input");
    cwdInput.type = "text";
    cwdInput.className = "mono-input";
    cwdInput.placeholder = "/Users/eladm/projects/...";
    cwdInput.value = action.cwd || "";
    cwdInput.addEventListener("input", () => {
      action.cwd = cwdInput.value;
      onChange(action);
    });
    cwdField.appendChild(cwdLbl);
    cwdField.appendChild(cwdInput);
    container.appendChild(cwdField);
  }

  function renderSequenceFields(container, action, onChange, rerender) {
    if (!Array.isArray(action.steps)) action.steps = [];

    const list = document.createElement("div");
    list.className = "seq-list";

    action.steps.forEach((step, idx) => {
      const card = document.createElement("div");
      card.className = "seq-step-card";

      const hdr = document.createElement("div");
      hdr.className = "seq-step-header";

      const num = document.createElement("span");
      num.className = "seq-step-num";
      num.textContent = `STEP ${idx + 1}`;

      const delayWrap = document.createElement("label");
      delayWrap.className = "seq-delay-wrap";
      delayWrap.textContent = "Delay (ms)";
      const delayInput = document.createElement("input");
      delayInput.type = "number";
      delayInput.min = "0";
      delayInput.max = "30000";
      delayInput.step = "50";
      delayInput.value = String(step.delayMs ?? 0);
      delayInput.addEventListener("input", () => {
        step.delayMs = Math.max(0, Number(delayInput.value) || 0);
        onChange(action);
      });
      delayWrap.appendChild(delayInput);

      const ctrls = document.createElement("div");
      ctrls.className = "seq-step-controls";

      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "btn btn-xs btn-ghost";
      upBtn.textContent = "\u2191";
      upBtn.title = "Move up";
      upBtn.disabled = idx === 0;
      upBtn.addEventListener("click", () => {
        const tmp = action.steps[idx - 1];
        action.steps[idx - 1] = action.steps[idx];
        action.steps[idx] = tmp;
        onChange(action);
        rerender();
      });

      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = "btn btn-xs btn-ghost";
      downBtn.textContent = "\u2193";
      downBtn.title = "Move down";
      downBtn.disabled = idx === action.steps.length - 1;
      downBtn.addEventListener("click", () => {
        const tmp = action.steps[idx + 1];
        action.steps[idx + 1] = action.steps[idx];
        action.steps[idx] = tmp;
        onChange(action);
        rerender();
      });

      const remBtn = document.createElement("button");
      remBtn.type = "button";
      remBtn.className = "btn btn-xs btn-danger-ghost";
      remBtn.textContent = "\u00D7";
      remBtn.title = "Remove step";
      remBtn.addEventListener("click", () => {
        action.steps.splice(idx, 1);
        onChange(action);
        rerender();
      });

      ctrls.appendChild(upBtn);
      ctrls.appendChild(downBtn);
      ctrls.appendChild(remBtn);

      hdr.appendChild(num);
      hdr.appendChild(delayWrap);
      hdr.appendChild(ctrls);
      card.appendChild(hdr);

      const stepEditorMount = document.createElement("div");
      renderActionEditor(stepEditorMount, step.action || defaultActionForType("hotkey"), {
        allowSequence: false,
        onChange: (nextStepAction) => {
          step.action = nextStepAction;
          onChange(action);
        },
      });
      card.appendChild(stepEditorMount);
      list.appendChild(card);
    });

    container.appendChild(list);

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "btn btn-xs btn-secondary";
    addBtn.style.marginTop = "8px";
    addBtn.textContent = "+ Add Step";
    addBtn.addEventListener("click", () => {
      action.steps.push({
        action: defaultActionForType("hotkey"),
        delayMs: 120,
      });
      onChange(action);
      rerender();
    });
    container.appendChild(addBtn);
  }

  // =========================================================================
  // Reusable Sound Effect Picker
  // =========================================================================

  function renderSoundEditor(container, sound, onChange) {
    container.innerHTML = "";
    const box = document.createElement("div");
    box.className = "sound-editor-box";

    const currentMode = !sound ? "none" : sound.source === "file" ? "file" : "system";

    // Segmented source picker
    const seg = document.createElement("div");
    seg.className = "segmented";
    const opts = [
      { id: "none", label: "None" },
      { id: "system", label: "macOS System" },
      { id: "file", label: "Custom Sound" },
    ];
    for (const o of opts) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `seg-btn ${currentMode === o.id ? "active" : ""}`;
      b.textContent = o.label;
      b.addEventListener("click", async () => {
        let next = null;
        if (o.id === "system") {
          const defaultSys = (store.sounds.system && store.sounds.system[0]) || "Pop";
          next = { source: "system", value: (sound && sound.source === "system" && sound.value) || defaultSys, volume: (sound && sound.volume) ?? 0.8 };
        } else if (o.id === "file") {
          try {
            const fresh = await apiRequest("GET", "/api/sounds");
            if (fresh) {
              store.sounds = {
                system: Array.isArray(fresh.system) && fresh.system.length ? fresh.system : store.sounds.system,
                custom: Array.isArray(fresh.custom) ? fresh.custom : [],
              };
            }
          } catch {
            // keep cached sounds catalog
          }
          const defaultCustom = store.sounds.custom && store.sounds.custom[0] ? store.sounds.custom[0].path : "";
          next = { source: "file", value: (sound && sound.source === "file" && sound.value) || defaultCustom, volume: (sound && sound.volume) ?? 0.8 };
        }
        onChange(next);
        renderSoundEditor(container, next, onChange);
      });
      seg.appendChild(b);
    }
    box.appendChild(seg);

    if (currentMode !== "none" && sound) {
      const row = document.createElement("div");
      row.className = "sound-controls-row";

      if (currentMode === "system") {
        const sel = document.createElement("select");
        const list = store.sounds.system && store.sounds.system.length ? store.sounds.system : DEFAULT_SYSTEM_SOUNDS;
        let hasCurrent = false;
        for (const name of list) {
          const opt = document.createElement("option");
          opt.value = name;
          opt.textContent = name;
          if (sound.value === name) {
            opt.selected = true;
            hasCurrent = true;
          }
          sel.appendChild(opt);
        }
        if (!hasCurrent && sound.value) {
          const opt = document.createElement("option");
          opt.value = sound.value;
          opt.textContent = sound.value;
          opt.selected = true;
          sel.appendChild(opt);
        }
        sel.addEventListener("change", () => {
          sound.value = sel.value;
          onChange(sound);
        });
        row.appendChild(sel);
      } else {
        // Custom sound dropdown + path input
        const customList = store.sounds.custom || [];
        if (customList.length > 0) {
          const sel = document.createElement("select");
          const customEntryOpt = document.createElement("option");
          customEntryOpt.value = "__manual__";
          customEntryOpt.textContent = "Custom file path...";
          sel.appendChild(customEntryOpt);

          let matched = false;
          for (const item of customList) {
            const opt = document.createElement("option");
            opt.value = item.path;
            opt.textContent = item.name;
            if (sound.value === item.path) {
              opt.selected = true;
              matched = true;
            }
            sel.appendChild(opt);
          }
          if (!matched) customEntryOpt.selected = true;

          const pathInput = document.createElement("input");
          pathInput.type = "text";
          pathInput.className = "mono-input";
          pathInput.placeholder = "/path/to/sound.wav";
          pathInput.value = sound.value || "";

          sel.addEventListener("change", () => {
            if (sel.value !== "__manual__") {
              sound.value = sel.value;
              pathInput.value = sel.value;
              onChange(sound);
            } else {
              pathInput.focus();
            }
          });
          pathInput.addEventListener("input", () => {
            sound.value = pathInput.value.trim();
            const m = customList.find((c) => c.path === sound.value);
            sel.value = m ? m.path : "__manual__";
            onChange(sound);
          });

          const col = document.createElement("div");
          col.style.flex = "1";
          col.style.display = "flex";
          col.style.flexDirection = "column";
          col.style.gap = "6px";
          col.appendChild(sel);
          col.appendChild(pathInput);
          row.appendChild(col);
        } else {
          const pathInput = document.createElement("input");
          pathInput.type = "text";
          pathInput.className = "mono-input";
          pathInput.placeholder = "Drop files in sounds/ or enter full audio path";
          pathInput.value = sound.value || "";
          pathInput.addEventListener("input", () => {
            sound.value = pathInput.value.trim();
            onChange(sound);
          });
          row.appendChild(pathInput);
        }
      }

      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = "btn btn-xs btn-secondary";
      previewBtn.textContent = "\u25B6 Preview";
      previewBtn.addEventListener("click", async () => {
        if (!sound.value) {
          showToast("Select or enter a sound first", "error");
          return;
        }
        previewBtn.disabled = true;
        try {
          const res = await apiRequest("POST", "/api/sounds/preview", {
            source: sound.source,
            value: sound.value,
            volume: sound.volume ?? 0.8,
          });
          if (!res.ok) {
            showToast(res.error || "Sound preview failed", "error");
          }
        } catch (err) {
          showToast(`Preview error: ${err.message}`, "error");
        } finally {
          previewBtn.disabled = false;
        }
      });
      row.appendChild(previewBtn);
      box.appendChild(row);

      // Volume slider
      const volRow = document.createElement("div");
      volRow.className = "sound-volume-row";
      const volLbl = document.createElement("span");
      volLbl.textContent = "Volume";
      const slider = document.createElement("input");
      slider.type = "range";
      slider.min = "0.1";
      slider.max = "1.0";
      slider.step = "0.05";
      slider.value = String(sound.volume ?? 0.8);
      const valSpan = document.createElement("span");
      valSpan.className = "volume-val";
      valSpan.textContent = `${Math.round((sound.volume ?? 0.8) * 100)}%`;

      slider.addEventListener("input", () => {
        const v = Number(slider.value);
        sound.volume = v;
        valSpan.textContent = `${Math.round(v * 100)}%`;
        onChange(sound);
      });

      volRow.appendChild(volLbl);
      volRow.appendChild(slider);
      volRow.appendChild(valSpan);
      box.appendChild(volRow);
    }

    container.appendChild(box);
  }

  // =========================================================================
  // Quick Presets Bar
  // =========================================================================

  function renderPresetsBar() {
    const bar = document.getElementById("presets-bar");
    bar.innerHTML = QUICK_PRESETS.map(
      (p, idx) => `<button type="button" class="preset-chip" data-preset-idx="${idx}">${esc(p.chip)}</button>`
    ).join("");
  }

  function applyQuickPreset(idx) {
    const preset = QUICK_PRESETS[idx];
    if (!preset || !store.mappingDraft) return;
    store.mappingDraft.label = preset.label;
    store.mappingDraft.action = deepClone(preset.action);
    markDraftDirty();
    renderInspector();
    showToast(`Applied preset: ${preset.chip}`, "info", 1800);
  }

  // =========================================================================
  // Sanitize & Serialize Mapping Draft
  // =========================================================================

  function cleanSound(s) {
    if (!s || !s.value || !String(s.value).trim()) return null;
    return {
      source: s.source === "file" ? "file" : "system",
      value: String(s.value).trim(),
      volume: typeof s.volume === "number" ? Number(s.volume.toFixed(2)) : 0.8,
    };
  }

  function cleanAction(a) {
    if (!a || !a.type) return defaultActionForType("hotkey");
    switch (a.type) {
      case "hotkey": {
        const out = {
          type: "hotkey",
          key: String(a.key || "").trim().toLowerCase(),
          modifiers: Array.isArray(a.modifiers) ? [...a.modifiers] : [],
        };
        if (a.mode === "hold" || a.mode === "release") out.mode = a.mode;
        return out;
      }
      case "prompt":
        return {
          type: "prompt",
          text: String(a.text || ""),
          pressEnter: a.pressEnter !== false,
        };
      case "focus_app":
        return {
          type: "focus_app",
          bundleId: String(a.bundleId || "").trim(),
          pinLayerId: a.pinLayerId || null,
        };
      case "grokbot_agent": {
        const out = {
          type: "grokbot_agent",
          agentId: String(a.agentId || "").trim(),
        };
        if (a.prompt && String(a.prompt).trim()) out.prompt = String(a.prompt).trim();
        return out;
      }
      case "switch_layer": {
        const out = { type: "switch_layer", mode: a.mode || "auto" };
        if (out.mode === "pin") out.layerId = a.layerId || "global";
        if (out.mode === "cycle") out.cycleLayers = Array.isArray(a.cycleLayers) ? [...a.cycleLayers] : [];
        return out;
      }
      case "shell": {
        const out = { type: "shell", command: String(a.command || "") };
        if (a.cwd && String(a.cwd).trim()) out.cwd = String(a.cwd).trim();
        return out;
      }
      case "sequence":
        return {
          type: "sequence",
          steps: (Array.isArray(a.steps) ? a.steps : []).map((st) => ({
            action: cleanAction(st.action),
            delayMs: Math.max(0, Number(st.delayMs) || 0),
          })),
        };
      default:
        return deepClone(a);
    }
  }

  function validateAction(a) {
    if (a.type === "hotkey" && !a.key) return "Hotkey requires a key name (e.g. enter, esc, n)";
    if (a.type === "focus_app" && !a.bundleId) return "Focus App requires a macOS Bundle ID";
    if (a.type === "grokbot_agent" && !a.agentId) return "Grok Bot Agent requires a bot ID or link";
    if (a.type === "shell" && !a.command.trim()) return "Shell action requires a command";
    if (a.type === "switch_layer" && a.mode === "cycle" && (!a.cycleLayers || !a.cycleLayers.length)) {
      return "Cycle Layers requires at least one layer checked";
    }
    if (a.type === "sequence") {
      if (!a.steps || !a.steps.length) return "Sequence requires at least one step";
      for (let i = 0; i < a.steps.length; i++) {
        const err = validateAction(a.steps[i].action);
        if (err) return `Step ${i + 1}: ${err}`;
      }
    }
    return null;
  }

  function buildMappingPayload() {
    const d = store.mappingDraft;
    const action = cleanAction(d.action);
    const err = validateAction(action);
    if (err) throw new Error(err);

    const payload = {
      action,
      sound: cleanSound(d.sound),
    };
    const trimmedLabel = String(d.label || "").trim();
    if (trimmedLabel) payload.label = trimmedLabel;

    if (d.releaseEnabled) {
      const relAction = cleanAction(d.onRelease.action);
      const relErr = validateAction(relAction);
      if (relErr) throw new Error(`On-Release: ${relErr}`);
      payload.onRelease = {
        action: relAction,
        sound: cleanSound(d.onRelease.sound),
      };
    } else {
      payload.onRelease = null;
    }
    return payload;
  }

  // =========================================================================
  // Test Result Banner
  // =========================================================================

  function showTestResult(ok, text) {
    const box = document.getElementById("test-result-box");
    box.className = `test-result-box ${ok ? "ok" : "err"}`;
    box.textContent = text;
    box.classList.remove("hidden");
  }

  function hideTestResult() {
    const box = document.getElementById("test-result-box");
    if (box) box.classList.add("hidden");
  }

  // =========================================================================
  // Render: Live Activity Log
  // =========================================================================

  function renderActivityLog() {
    const list = document.getElementById("activity-list");
    const countEl = document.getElementById("activity-count");
    const tabBadge = document.getElementById("activity-count-badge");
    const count = store.activities.length;
    countEl.textContent = String(count);
    tabBadge.textContent = String(count);

    if (count === 0) {
      list.innerHTML = `<div class="activity-empty">No activity yet. Press a Comfy button or test an action.</div>`;
      return;
    }

    list.innerHTML = store.activities
      .map((entry) => {
        const kind = entry.kind || "system";
        const btnName = entry.buttonLabel || entry.keyId || "";
        const layerHtml = entry.layerId
          ? `<span class="act-layer-pill">${esc(getLayerName(entry.layerId))}</span>`
          : "";
        const summaryHtml = entry.actionSummary
          ? `<span class="act-summary">${esc(entry.actionSummary)}</span>`
          : "";
        const soundHtml = entry.sound
          ? `<span class="act-sound" title="Sound played">&#9834; ${esc(entry.sound)}</span>`
          : "";
        const outputHtml = entry.output
          ? `<div class="act-output">${esc(entry.output)}</div>`
          : "";
        const errorHtml = entry.error
          ? `<div class="act-error">${esc(entry.error)}</div>`
          : "";

        return `
        <div class="act-row kind-${esc(kind)}">
          <div class="act-main">
            <span class="act-time">${esc(formatTime(entry.timestamp))}</span>
            <span class="act-kind ${esc(kind)}">${esc(kind)}</span>
            ${btnName ? `<span class="act-btn-name">${esc(btnName)}</span>` : ""}
            ${layerHtml}
            ${summaryHtml}
            ${soundHtml}
          </div>
          ${outputHtml}
          ${errorHtml}
        </div>`;
      })
      .join("");
  }

  // =========================================================================
  // Layer Modal (Create / Edit)
  // =========================================================================

  function openLayerModal(mode, layerId = null) {
    store.layerModalMode = mode;
    store.layerModalEditId = layerId;

    const backdrop = document.getElementById("layer-modal-backdrop");
    const titleEl = document.getElementById("layer-modal-title");
    const submitBtn = document.getElementById("btn-layer-modal-submit");
    const nameInput = document.getElementById("layer-name-input");
    const bundleInput = document.getElementById("layer-bundle-input");
    const colorInput = document.getElementById("layer-color-input");
    const useActiveBtn = document.getElementById("btn-use-frontmost-app");

    if (store.state && store.state.frontmostApp && store.state.frontmostApp.bundleId) {
      useActiveBtn.classList.remove("hidden");
      useActiveBtn.dataset.bundle = store.state.frontmostApp.bundleId;
      useActiveBtn.dataset.name = store.state.frontmostApp.name || "";
      useActiveBtn.textContent = `Active: ${store.state.frontmostApp.name || store.state.frontmostApp.bundleId}`;
    } else {
      useActiveBtn.classList.add("hidden");
    }

    if (mode === "edit" && layerId) {
      const layer = getLayer(layerId);
      if (!layer) return;
      titleEl.textContent = `Edit Layer: ${layer.name}`;
      submitBtn.textContent = "Save Layer";
      nameInput.value = layer.name || "";
      bundleInput.value = layer.bundleId || "";
      populateLayerAppSelect(layer.bundleId || "");
      setSwatchColor("layer-swatches", colorInput, layer.color || "#3b82f6");
    } else {
      titleEl.textContent = "New Layer";
      submitBtn.textContent = "Create Layer";
      nameInput.value = "";
      bundleInput.value = "";
      populateLayerAppSelect("");
      const nextColor = COMFY_PALETTE[getOrderedLayers().length % COMFY_PALETTE.length].hex;
      setSwatchColor("layer-swatches", colorInput, nextColor);
    }

    backdrop.classList.remove("hidden");
    nameInput.focus();
  }

  function closeLayerModal() {
    document.getElementById("layer-modal-backdrop").classList.add("hidden");
  }

  // =========================================================================
  // Actions / Mutations
  // =========================================================================

  async function setMode(patch) {
    try {
      const res = await apiRequest("POST", "/api/mode", patch);
      if (res && res.state) applyState(res.state);
    } catch (err) {
      showToast(`Mode update failed: ${err.message}`, "error");
    }
  }

  function toggleRecordMode(forceVal) {
    const next = typeof forceVal === "boolean" ? forceVal : !(store.state && store.state.recordMode);
    setMode({ recordMode: next });
  }

  function togglePauseMode() {
    const next = !(store.state && store.state.paused);
    setMode({ paused: next });
  }

  // =========================================================================
  // Master Render & Event Wiring
  // =========================================================================

  function renderAll() {
    renderStatusBar();
    renderPermissionBanner();
    renderRecordDrawerVisibility();
    renderLayerBar();
    renderButtonPad();
    if (!store.mappingDraft && store.selectedKeyId) {
      loadInspectorDraft();
    }
    renderInspector();
    renderActivityLog();
  }

  function bindEvents() {
    // Swatches init
    buildSwatches("rec-swatches", document.getElementById("rec-input-color"), "#ef4444");
    buildSwatches("hw-swatches", document.getElementById("hw-color"), "#3b82f6");
    buildSwatches("layer-swatches", document.getElementById("layer-color-input"), "#3b82f6");
    renderPresetsBar();

    // Topbar toggles
    document.getElementById("btn-templates-open").addEventListener("click", () => openTemplatesModal());
    document.getElementById("btn-tpl-modal-close").addEventListener("click", closeTemplatesModal);
    document.getElementById("btn-tpl-modal-done").addEventListener("click", closeTemplatesModal);
    document.getElementById("tpl-modal-backdrop").addEventListener("click", (e) => {
      if (e.target.id === "tpl-modal-backdrop") closeTemplatesModal();
    });
    document.getElementById("tpl-mode-group").addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      templateApplyMode = btn.dataset.mode === "replace" ? "replace" : "merge";
      for (const b of document.querySelectorAll("#tpl-mode-group .seg-btn")) {
        b.classList.toggle("active", b.dataset.mode === templateApplyMode);
      }
      renderTemplatesList();
    });
    document.getElementById("tpl-save-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const nameInput = document.getElementById("tpl-save-name");
      const descInput = document.getElementById("tpl-save-desc");
      const name = nameInput.value.trim();
      if (!name) return;
      try {
        const res = await apiRequest("POST", "/api/templates", {
          name,
          description: descInput.value.trim(),
          includeButtons: true,
        });
        if (res && res.templates) {
          templatesCache = res.templates;
          renderTemplatesList();
        }
        nameInput.value = "";
        descInput.value = "";
        showToast(`Saved template "${name}"`, "success");
      } catch (err) {
        showToast(`Failed to save template: ${err.message}`, "error");
      }
    });
    document.getElementById("tpl-list").addEventListener("click", async (e) => {
      const applyBtn = e.target.closest("[data-tpl-apply]");
      if (applyBtn) {
        const id = applyBtn.dataset.tplApply;
        const tpl = templatesCache.find((t) => t.id === id);
        if (
          templateApplyMode === "replace" &&
          !confirm(
            `Replace ALL existing mappings with "${tpl ? tpl.name : id}"? (Your recorded physical keys stay intact.)`
          )
        ) {
          return;
        }
        applyBtn.disabled = true;
        try {
          const organizeButtons = document.getElementById("tpl-opt-organize").checked;
          const applySounds = document.getElementById("tpl-opt-sounds").checked;
          const res = await apiRequest(
            "POST",
            `/api/templates/${encodeURIComponent(id)}/apply`,
            { mode: templateApplyMode, organizeButtons, applySounds }
          );
          if (res && res.config) {
            store.mappingDirty = false;
            applyConfig(res.config);
          }
          const msg =
            templateApplyMode === "merge"
              ? `Loaded "${tpl ? tpl.name : id}": added ${res.addedMappings} mappings, kept ${res.keptMappings} of yours.`
              : `Replaced mappings with "${tpl ? tpl.name : id}" (${res.addedMappings} mappings).`;
          showToast(msg, "success");
          closeTemplatesModal();
        } catch (err) {
          showToast(`Failed to apply template: ${err.message}`, "error");
          applyBtn.disabled = false;
        }
        return;
      }

      const delBtn = e.target.closest("[data-tpl-delete]");
      if (delBtn) {
        const id = delBtn.dataset.tplDelete;
        const tpl = templatesCache.find((t) => t.id === id);
        if (!confirm(`Delete saved template "${tpl ? tpl.name : id}"?`)) return;
        try {
          const res = await apiRequest("DELETE", `/api/templates/${encodeURIComponent(id)}`);
          if (res && res.templates) {
            templatesCache = res.templates;
            renderTemplatesList();
          }
          showToast("Deleted template", "info");
        } catch (err) {
          showToast(`Delete failed: ${err.message}`, "error");
        }
      }
    });

    document.getElementById("btn-perm-walkthrough").addEventListener("click", () => openPermissionsModal());
    document.getElementById("btn-banner-walkthrough").addEventListener("click", () => openPermissionsModal());
    document.getElementById("btn-perm-modal-close").addEventListener("click", closePermissionsModal);
    document.getElementById("btn-perm-modal-done").addEventListener("click", closePermissionsModal);
    document.getElementById("perm-modal-backdrop").addEventListener("click", (e) => {
      if (e.target.id === "perm-modal-backdrop") closePermissionsModal();
    });
    document.getElementById("btn-pw-start-record").addEventListener("click", () => {
      closePermissionsModal();
      toggleRecordMode(true);
    });
    document.getElementById("btn-pw-reveal-host").addEventListener("click", () =>
      apiRequest("POST", "/api/permissions/reveal", { target: "host" }).catch((err) =>
        showToast(err.message, "error")
      )
    );
    document.getElementById("btn-pw-reveal-native").addEventListener("click", () =>
      apiRequest("POST", "/api/permissions/reveal", { target: "native" }).catch((err) =>
        showToast(err.message, "error")
      )
    );
    document.getElementById("btn-pw-reveal-bun").addEventListener("click", () =>
      apiRequest("POST", "/api/permissions/reveal", { target: "bun" }).catch((err) =>
        showToast(err.message, "error")
      )
    );
    document.getElementById("btn-pw-copy-host").addEventListener("click", () =>
      copyPathText(permEnvCache && permEnvCache.recommendedTargetPath, "app")
    );
    document.getElementById("btn-pw-copy-native").addEventListener("click", () =>
      copyPathText(permEnvCache && permEnvCache.nativeBinaryPath, "compy-hid")
    );
    document.getElementById("btn-pw-copy-bun").addEventListener("click", () =>
      copyPathText(permEnvCache && permEnvCache.bunPath, "bun")
    );
    document.getElementById("btn-pw-prompt-im").addEventListener("click", async () => {
      await apiRequest("POST", "/api/permissions/request", { pane: "inputMonitoring" });
      showToast("Triggered macOS Input Monitoring prompt", "info");
    });
    document.getElementById("btn-pw-open-im").addEventListener("click", async () => {
      await apiRequest("POST", "/api/permissions/open", { pane: "inputMonitoring" });
    });
    document.getElementById("btn-pw-prompt-ax").addEventListener("click", async () => {
      await apiRequest("POST", "/api/permissions/request", { pane: "accessibility" });
      showToast("Triggered macOS Accessibility prompt", "info");
    });
    document.getElementById("btn-pw-open-ax").addEventListener("click", async () => {
      await apiRequest("POST", "/api/permissions/open", { pane: "accessibility" });
    });
    document.getElementById("btn-pw-recheck").addEventListener("click", async () => {
      await apiRequest("POST", "/api/permissions/check");
      showToast("Re-checked macOS permissions", "info");
    });
    document.getElementById("btn-pw-reconnect").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "Reconnecting...";
      try {
        await apiRequest("POST", "/api/permissions/reconnect");
        showToast("Reconnecting HID helper to verify permissions...", "info");
      } catch (err) {
        showToast(`Reconnect failed: ${err.message}`, "error");
      } finally {
        setTimeout(() => {
          btn.disabled = false;
          btn.textContent = "Reconnect HID & Verify";
        }, 900);
      }
    });

    document.getElementById("btn-record-toggle").addEventListener("click", () => toggleRecordMode());
    document.getElementById("btn-stop-record").addEventListener("click", () => toggleRecordMode(false));
    document.getElementById("btn-pause-toggle").addEventListener("click", () => togglePauseMode());
    document.getElementById("btn-top-unpin").addEventListener("click", () => setMode({ pinnedLayerId: null }));

    // Permissions re-check & System Settings deep-links
    document.getElementById("btn-open-im").addEventListener("click", async () => {
      try {
        await apiRequest("POST", "/api/permissions/open", { pane: "inputMonitoring" });
      } catch (err) {
        showToast(`Failed to open settings: ${err.message}`, "error");
      }
    });
    document.getElementById("btn-open-ax").addEventListener("click", async () => {
      try {
        await apiRequest("POST", "/api/permissions/open", { pane: "accessibility" });
      } catch (err) {
        showToast(`Failed to open settings: ${err.message}`, "error");
      }
    });
    document.getElementById("btn-recheck-perms").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "Checking...";
      try {
        await apiRequest("POST", "/api/permissions/check");
        showToast("Permission check requested", "info");
      } catch (err) {
        showToast(`Permission check failed: ${err.message}`, "error");
      } finally {
        setTimeout(() => {
          btn.disabled = false;
          btn.textContent = "Re-check Permissions";
        }, 600);
      }
    });

    // Record mode type segmented buttons
    document.getElementById("rec-type-group").addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      setRecordType(btn.dataset.type, true);
    });

    // Record mode stream item click
    document.getElementById("record-stream-list").addEventListener("click", (e) => {
      const item = e.target.closest(".stream-item");
      if (!item) return;
      const idx = Number(item.dataset.streamIdx);
      const sig = store.recStream[idx];
      if (!sig) return;
      const existing =
        store.config && store.config.buttons ? store.config.buttons[sig.keyId] || null : null;
      selectRecordTarget(sig.keyId, sig.rawHex, sig.kind, existing);
    });

    // Record mode jump to mapping
    document.getElementById("btn-rec-jump-mapping").addEventListener("click", () => {
      if (!store.recCapture) return;
      store.selectedKeyId = store.recCapture.keyId;
      store.hwEditOpen = false;
      loadInspectorDraft();
      renderButtonPad();
      renderInspector();
      toggleRecordMode(false);
    });

    // Record form submit (PUT /api/buttons/:keyId — keeps Record Mode active!)
    document.getElementById("record-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!store.recCapture) return;

      const keyId = store.recCapture.keyId;
      const label = document.getElementById("rec-input-label").value.trim();
      if (!label) {
        showToast("Please enter a button label", "error");
        return;
      }

      const payload = {
        label,
        type: store.recType,
        group: document.getElementById("rec-input-group").value,
        color: document.getElementById("rec-input-color").value,
        cooldownMs: Math.max(0, Number(document.getElementById("rec-input-cooldown").value) || 0),
      };
      const rg = document.getElementById("rec-input-rollergroup").value.trim();
      if (store.recType === "roller" && rg) payload.rollerGroup = rg;
      if (store.recCapture.rawHex) payload.rawHex = store.recCapture.rawHex;

      const saveBtn = document.getElementById("btn-rec-save");
      saveBtn.disabled = true;
      try {
        const res = await apiRequest("PUT", `/api/buttons/${encodeURIComponent(keyId)}`, payload);
        if (res && res.config) {
          store.selectedKeyId = keyId;
          applyConfig(res.config);
        }
        showToast(`Saved "${label}" (${keyId}) — press next key!`, "success");
        // Reset capture prompt cleanly while staying in Record Mode
        store.recCapture = null;
        document.getElementById("rec-input-label").value = "";
        updateRecordCaptureUI();
      } catch (err) {
        showToast(`Failed to save button: ${err.message}`, "error");
        saveBtn.disabled = false;
      }
    });

    // Layer tabs click
    document.getElementById("layer-tabs").addEventListener("click", (e) => {
      const tab = e.target.closest(".layer-tab");
      if (!tab) return;
      const nextId = tab.dataset.layerId;
      if (!nextId || nextId === store.selectedLayerId) return;
      store.selectedLayerId = nextId;
      loadInspectorDraft();
      renderLayerBar();
      renderButtonPad();
      renderInspector();
    });

    // Layer toolbar actions
    document.getElementById("btn-layer-pin").addEventListener("click", () => {
      const isPinned = store.state && store.state.pinnedLayerId === store.selectedLayerId;
      setMode({ pinnedLayerId: isPinned ? null : store.selectedLayerId });
    });

    document.getElementById("btn-layer-new").addEventListener("click", () => openLayerModal("create"));
    document.getElementById("btn-layer-edit").addEventListener("click", () => {
      if (store.selectedLayerId !== "global") openLayerModal("edit", store.selectedLayerId);
    });

    document.getElementById("btn-layer-delete").addEventListener("click", async () => {
      if (store.selectedLayerId === "global") return;
      const name = getLayerName(store.selectedLayerId);
      if (!confirm(`Delete layer "${name}" and all its mappings?`)) return;
      try {
        const res = await apiRequest("DELETE", `/api/layers/${encodeURIComponent(store.selectedLayerId)}`);
        store.selectedLayerId = "global";
        if (res && res.config) applyConfig(res.config);
        showToast(`Deleted layer "${name}"`, "info");
      } catch (err) {
        showToast(`Delete failed: ${err.message}`, "error");
      }
    });

    // Layer modal controls
    document.getElementById("btn-layer-modal-close").addEventListener("click", closeLayerModal);
    document.getElementById("btn-layer-modal-cancel").addEventListener("click", closeLayerModal);
    document.getElementById("layer-modal-backdrop").addEventListener("click", (e) => {
      if (e.target.id === "layer-modal-backdrop") closeLayerModal();
    });

    document.getElementById("layer-app-select").addEventListener("change", (e) => {
      const val = e.target.value;
      document.getElementById("layer-bundle-input").value = val;
      if (val) {
        const nameInput = document.getElementById("layer-name-input");
        if (!nameInput.value.trim()) {
          nameInput.value = resolveAppDisplayName(val);
        }
      }
    });

    document.querySelector(".bundle-quick-row").addEventListener("click", (e) => {
      const chip = e.target.closest(".mini-chip");
      if (!chip) return;
      const bundle = chip.dataset.bundle;
      const appName = chip.dataset.name;
      if (bundle) {
        document.getElementById("layer-bundle-input").value = bundle;
        populateLayerAppSelect(bundle);
        const nameInput = document.getElementById("layer-name-input");
        if (!nameInput.value.trim() && appName) {
          nameInput.value = appName;
        }
      }
    });

    document.getElementById("layer-modal-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("layer-name-input").value.trim();
      const bundleRaw = document.getElementById("layer-bundle-input").value.trim();
      const color = document.getElementById("layer-color-input").value;
      if (!name) return;

      const payload = {
        name,
        bundleId: bundleRaw || null,
        color,
      };

      try {
        if (store.layerModalMode === "edit" && store.layerModalEditId) {
          const res = await apiRequest(
            "PUT",
            `/api/layers/${encodeURIComponent(store.layerModalEditId)}`,
            payload
          );
          if (res && res.config) applyConfig(res.config);
          showToast(`Updated layer "${name}"`, "success");
        } else {
          const res = await apiRequest("POST", "/api/layers", payload);
          if (res && res.layer && res.layer.id) {
            store.selectedLayerId = res.layer.id;
          }
          if (res && res.config) applyConfig(res.config);
          showToast(`Created layer "${name}"`, "success");
        }
        closeLayerModal();
      } catch (err) {
        showToast(`Layer save failed: ${err.message}`, "error");
      }
    });

    // Pad view switcher (Comfy-5 Hardware View vs Grid View)
    document.getElementById("pad-view-toggle").addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      const nextView = btn.dataset.view === "grid" ? "grid" : "hardware";
      if (nextView === padViewMode) return;
      padViewMode = nextView;
      for (const b of document.querySelectorAll("#pad-view-toggle .seg-btn")) {
        b.classList.toggle("active", b.dataset.view === padViewMode);
      }
      renderButtonPad();
    });

    // Button Pad selection
    document.getElementById("button-pad-container").addEventListener("click", (e) => {
      const tile = e.target.closest(".btn-tile");
      if (!tile) return;
      const keyId = tile.dataset.keyId;
      if (!keyId) return;
      store.selectedKeyId = keyId;
      store.hwEditOpen = false;
      loadInspectorDraft();
      renderButtonPad();
      renderInspector();
    });

    // Hardware Edit Form
    document.getElementById("btn-hw-cancel").addEventListener("click", () => {
      store.hwEditOpen = false;
      renderHardwareEditForm();
      renderInspectorHeaderAndContext();
    });

    document.getElementById("hw-type").addEventListener("change", (e) => {
      const cd = document.getElementById("hw-cooldown");
      if (e.target.value === "roller" && Number(cd.value) === 0) cd.value = "200";
    });

    document.getElementById("hw-edit-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!store.selectedKeyId) return;
      const existing = store.config && store.config.buttons[store.selectedKeyId];
      const payload = {
        label: document.getElementById("hw-label").value.trim(),
        type: document.getElementById("hw-type").value,
        group: document.getElementById("hw-group").value,
        color: document.getElementById("hw-color").value,
        cooldownMs: Math.max(0, Number(document.getElementById("hw-cooldown").value) || 0),
      };
      const rg = document.getElementById("hw-rollergroup").value.trim();
      if (rg) payload.rollerGroup = rg;
      if (existing && existing.rawHex) payload.rawHex = existing.rawHex;

      try {
        const res = await apiRequest(
          "PUT",
          `/api/buttons/${encodeURIComponent(store.selectedKeyId)}`,
          payload
        );
        store.hwEditOpen = false;
        if (res && res.config) applyConfig(res.config);
        showToast(`Updated "${payload.label}"`, "success");
      } catch (err) {
        showToast(`Hardware update failed: ${err.message}`, "error");
      }
    });

    document.getElementById("btn-hw-delete").addEventListener("click", async () => {
      if (!store.selectedKeyId) return;
      const btn = store.config && store.config.buttons[store.selectedKeyId];
      const name = (btn && btn.label) || store.selectedKeyId;
      if (!confirm(`Delete button "${name}" (${store.selectedKeyId}) from all layers?`)) return;
      try {
        const res = await apiRequest(
          "DELETE",
          `/api/buttons/${encodeURIComponent(store.selectedKeyId)}`
        );
        store.selectedKeyId = null;
        store.hwEditOpen = false;
        store.mappingDraft = null;
        store.mappingDirty = false;
        if (res && res.config) applyConfig(res.config);
        showToast(`Deleted button "${name}"`, "info");
      } catch (err) {
        showToast(`Delete failed: ${err.message}`, "error");
      }
    });

    // Presets bar click
    document.getElementById("presets-bar").addEventListener("click", (e) => {
      const chip = e.target.closest(".preset-chip");
      if (!chip) return;
      applyQuickPreset(Number(chip.dataset.presetIdx));
    });

    // Mapping Label input
    document.getElementById("map-label-input").addEventListener("input", (e) => {
      if (!store.mappingDraft) return;
      store.mappingDraft.label = e.target.value;
      markDraftDirty();
    });

    // On-Release checkbox
    document.getElementById("release-enabled-checkbox").addEventListener("change", (e) => {
      if (!store.mappingDraft) return;
      store.mappingDraft.releaseEnabled = e.target.checked;
      markDraftDirty();
      renderInspector();
    });

    // Save Mapping
    document.getElementById("btn-map-save").addEventListener("click", async () => {
      if (!store.selectedKeyId || !store.mappingDraft) return;
      let payload;
      try {
        payload = buildMappingPayload();
      } catch (err) {
        showToast(err.message, "error");
        return;
      }

      const btn = document.getElementById("btn-map-save");
      btn.disabled = true;
      try {
        const res = await apiRequest(
          "PUT",
          `/api/layers/${encodeURIComponent(store.selectedLayerId)}/mappings/${encodeURIComponent(store.selectedKeyId)}`,
          payload
        );
        store.mappingDirty = false;
        if (res && res.config) applyConfig(res.config);
        showToast(`Saved mapping in ${getLayerName(store.selectedLayerId)}`, "success");
      } catch (err) {
        showToast(`Save failed: ${err.message}`, "error");
      } finally {
        btn.disabled = false;
      }
    });

    // Test Primary Action
    document.getElementById("btn-map-test").addEventListener("click", async () => {
      if (!store.mappingDraft) return;
      const action = cleanAction(store.mappingDraft.action);
      const err = validateAction(action);
      if (err) {
        showToast(err, "error");
        return;
      }
      await runTestAction(action, cleanSound(store.mappingDraft.sound));
    });

    // Test Release Action
    document.getElementById("btn-test-release").addEventListener("click", async () => {
      if (!store.mappingDraft || !store.mappingDraft.releaseEnabled) return;
      const action = cleanAction(store.mappingDraft.onRelease.action);
      const err = validateAction(action);
      if (err) {
        showToast(`On-Release: ${err}`, "error");
        return;
      }
      await runTestAction(action, cleanSound(store.mappingDraft.onRelease.sound));
    });

    // Clear Mapping Override
    document.getElementById("btn-map-clear").addEventListener("click", async () => {
      if (!store.selectedKeyId) return;
      try {
        const res = await apiRequest(
          "DELETE",
          `/api/layers/${encodeURIComponent(store.selectedLayerId)}/mappings/${encodeURIComponent(store.selectedKeyId)}`
        );
        store.mappingDirty = false;
        if (res && res.config) applyConfig(res.config);
        loadInspectorDraft();
        renderInspector();
        showToast(`Cleared mapping in ${getLayerName(store.selectedLayerId)}`, "info");
      } catch (err) {
        showToast(`Clear failed: ${err.message}`, "error");
      }
    });

    // Activity Log controls
    document.getElementById("btn-activity-clear").addEventListener("click", async () => {
      try {
        await apiRequest("POST", "/api/activity/clear");
        store.activities = [];
        renderActivityLog();
      } catch (err) {
        showToast(`Failed to clear log: ${err.message}`, "error");
      }
    });

    document.getElementById("btn-activity-toggle-size").addEventListener("click", (e) => {
      const panel = document.getElementById("activity-panel");
      const expanded = panel.classList.toggle("expanded");
      e.currentTarget.textContent = expanded ? "Compact" : "Expand";
    });

    // Mobile right column tabs
    const rightCol = document.querySelector(".right-column");
    rightCol.dataset.mobilePane = "inspector";
    document.querySelector(".right-mode-tabs").addEventListener("click", (e) => {
      const tab = e.target.closest(".right-tab");
      if (!tab) return;
      const pane = tab.dataset.pane;
      rightCol.dataset.mobilePane = pane;
      for (const t of document.querySelectorAll(".right-tab")) {
        t.classList.toggle("active", t.dataset.pane === pane);
      }
    });

    // Escape key closes modals
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        const tplModal = document.getElementById("tpl-modal-backdrop");
        if (tplModal && !tplModal.classList.contains("hidden")) {
          closeTemplatesModal();
          return;
        }
        const permModal = document.getElementById("perm-modal-backdrop");
        if (permModal && !permModal.classList.contains("hidden")) {
          closePermissionsModal();
          return;
        }
        const modal = document.getElementById("layer-modal-backdrop");
        if (!modal.classList.contains("hidden")) {
          closeLayerModal();
        }
      }
    });
  }

  async function runTestAction(action, sound) {
    hideTestResult();
    try {
      const res = await apiRequest("POST", "/api/actions/test", { action, sound });
      if (res && res.ok) {
        showToast(`Triggered: ${summarizeAction(action)}`, "success");
        if (res.output && String(res.output).trim()) {
          showTestResult(true, String(res.output).trim());
        }
      } else {
        const msg = (res && res.error) || "Action returned error";
        showToast(msg, "error");
        showTestResult(false, msg);
      }
    } catch (err) {
      showToast(`Test error: ${err.message}`, "error");
      showTestResult(false, err.message);
    }
  }

  // =========================================================================
  // Bootstrap
  // =========================================================================

  async function init() {
    bindEvents();
    connectWebSocket();
    loadPermissionEnv();
    loadInstalledApps();
    try {
      const snapshot = await apiRequest("GET", "/api/state");
      applySnapshot(snapshot);
    } catch (err) {
      console.warn("Initial /api/state fetch failed (waiting for WS):", err);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
