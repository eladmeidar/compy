import type { ConfigStore } from "./config";
import type { NativeBridge } from "./hid-bridge";
import { HidReportParser } from "./hid-parser";
import type { SoundPlayer } from "./sound";
import type {
  Action,
  ActivityEntry,
  ButtonDefinition,
  DeviceStatus,
  FrontmostApp,
  Mapping,
  NativeInboundEvent,
  ParsedHidEvent,
  PermissionStatus,
  RuntimeState,
  SoundConfig,
  WsServerMessage,
} from "./types";

export interface ShellResult {
  ok: boolean;
  output?: string;
  error?: string;
}

export type ShellRunner = (command: string, cwd?: string) => Promise<ShellResult>;

export async function defaultShellRunner(command: string, cwd?: string): Promise<ShellResult> {
  try {
    const proc = Bun.spawn(["/bin/zsh", "-lc", command], {
      cwd: cwd?.trim() || undefined,
      stdout: "pipe",
      stderr: "pipe",
    });

    const timeoutMs = 15_000;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        proc.kill();
      } catch {
        // Ignore
      }
    }, timeoutMs);

    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    clearTimeout(timer);

    if (timedOut) {
      return { ok: false, error: `Command timed out after ${timeoutMs / 1000}s` };
    }

    const combined = [stdout.trim(), stderr.trim()].filter(Boolean).join("\n");
    if (exitCode !== 0) {
      return {
        ok: false,
        output: stdout.trim() || undefined,
        error: stderr.trim() || `Exit code ${exitCode}`,
      };
    }

    return { ok: true, output: combined || undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function parseGrokBotAgentId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^[A-Za-z0-9_-]{1,128}$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const url = new URL(trimmed);
    const idParam = url.searchParams.get("id") || url.searchParams.get("agent");
    if (idParam && /^[A-Za-z0-9_-]{1,128}$/.test(idParam)) {
      return idParam;
    }
    const parts = url.pathname.replace(/\/+$/, "").split("/").filter(Boolean);
    if (parts.length >= 2 && parts[parts.length - 2] === "agent") {
      const candidate = parts[parts.length - 1]!;
      if (/^[A-Za-z0-9_-]{1,128}$/.test(candidate)) {
        return candidate;
      }
    }
  } catch {
    // Not a URL
  }
  return null;
}

export function buildGrokBotUrl(agentIdOrUrl: string, prompt?: string): string | null {
  const id = parseGrokBotAgentId(agentIdOrUrl);
  if (!id) return null;
  const trimmedPrompt = prompt?.trim();
  if (trimmedPrompt) {
    return `grokbot://app/v1/prompt?id=${encodeURIComponent(id)}&text=${encodeURIComponent(trimmedPrompt)}`;
  }
  return `grokbot://app/v1/agent?id=${encodeURIComponent(id)}`;
}

export function summarizeAction(action: Action): string {
  switch (action.type) {
    case "hotkey": {
      const mods = action.modifiers.map((m) => m.toUpperCase()).join("+");
      const combo = mods ? `${mods}+${action.key.toUpperCase()}` : action.key.toUpperCase();
      if (action.mode === "hold") return `Hold ${combo}`;
      if (action.mode === "release") return `Release ${combo}`;
      return combo;
    }
    case "prompt": {
      const snippet = action.text.replace(/\s+/g, " ").trim().slice(0, 36);
      return `Prompt: "${snippet}${action.text.length > 36 ? "..." : ""}"${action.pressEnter ? " ↵" : ""}`;
    }
    case "focus_app":
      return `Focus ${action.bundleId}`;
    case "grokbot_agent": {
      const id = parseGrokBotAgentId(action.agentId) ?? action.agentId;
      return action.prompt?.trim() ? `Grok Bot ${id} + prompt` : `Grok Bot: ${id}`;
    }
    case "switch_layer":
      if (action.mode === "auto") return "Layer: Auto";
      if (action.mode === "cycle") return "Cycle Layers";
      return `Pin Layer: ${action.layerId ?? "global"}`;
    case "shell": {
      const snippet = action.command.trim().slice(0, 36);
      return `$ ${snippet}${action.command.length > 36 ? "..." : ""}`;
    }
    case "sequence":
      return `Sequence (${action.steps.length} steps)`;
  }
}

const MAX_ACTIVITY = 100;

export class CompyEngine {
  private parser = new HidReportParser();
  private lastTriggeredAt = new Map<string, number>();
  private subscribers = new Set<(msg: WsServerMessage) => void>();
  private unsubscribeBridge: (() => void) | null = null;
  private activitySeq = 0;

  private device: DeviceStatus;
  private permissions: PermissionStatus = {
    accessibility: false,
    inputMonitoring: "unknown",
    seized: false,
  };
  private frontmostApp: FrontmostApp | null = null;
  private pinnedLayerId: string | null = null;
  private paused = false;
  private recordMode = false;
  private recentActivity: ActivityEntry[] = [];

  constructor(
    private readonly configStore: ConfigStore,
    private readonly bridge: NativeBridge,
    private readonly soundPlayer: SoundPlayer,
    private readonly shellRunner: ShellRunner = defaultShellRunner,
    private readonly sleepFn: (ms: number) => Promise<void> = (ms) =>
      new Promise((r) => setTimeout(r, ms)),
  ) {
    const cfg = configStore.get();
    this.device = {
      connected: false,
      seized: false,
      product: cfg.device.name,
      vendorId: cfg.device.vendorId,
      productId: cfg.device.productId,
      permissionError: null,
    };
  }

  start(): void {
    this.unsubscribeBridge = this.bridge.onEvent((event) => {
      this.handleNativeEvent(event);
    });
    this.bridge.start();
  }

  stop(): void {
    this.unsubscribeBridge?.();
    this.unsubscribeBridge = null;
    this.bridge.stop();
  }

  subscribe(listener: (msg: WsServerMessage) => void): () => void {
    this.subscribers.add(listener);
    return () => this.subscribers.delete(listener);
  }

  private broadcast(msg: WsServerMessage): void {
    for (const listener of this.subscribers) {
      try {
        listener(msg);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  broadcastConfig(): void {
    const config = this.configStore.get();
    if (this.pinnedLayerId && !config.layers[this.pinnedLayerId]) {
      this.pinnedLayerId = null;
    }
    this.broadcast({ type: "config", config });
    this.broadcast({ type: "state", state: this.getState() });
  }

  getEffectiveLayerId(): string {
    const cfg = this.configStore.get();
    if (this.pinnedLayerId && cfg.layers[this.pinnedLayerId]) {
      return this.pinnedLayerId;
    }
    if (this.frontmostApp?.bundleId) {
      for (const id of cfg.layerOrder) {
        const layer = cfg.layers[id];
        if (layer && layer.bundleId && layer.bundleId === this.frontmostApp.bundleId) {
          return id;
        }
      }
    }
    return "global";
  }

  getState(): RuntimeState {
    return {
      device: { ...this.device },
      permissions: { ...this.permissions },
      frontmostApp: this.frontmostApp ? { ...this.frontmostApp } : null,
      pinnedLayerId: this.pinnedLayerId,
      effectiveLayerId: this.getEffectiveLayerId(),
      paused: this.paused,
      recordMode: this.recordMode,
      recentActivity: [...this.recentActivity],
    };
  }

  setMode(patch: {
    paused?: boolean;
    recordMode?: boolean;
    pinnedLayerId?: string | null;
  }): RuntimeState {
    if (typeof patch.paused === "boolean") {
      this.paused = patch.paused;
    }
    if (typeof patch.recordMode === "boolean") {
      this.recordMode = patch.recordMode;
    }
    if (patch.pinnedLayerId !== undefined) {
      const cfg = this.configStore.get();
      if (patch.pinnedLayerId === null || patch.pinnedLayerId === "") {
        this.pinnedLayerId = null;
      } else if (cfg.layers[patch.pinnedLayerId]) {
        this.pinnedLayerId = patch.pinnedLayerId;
      }
    }
    const state = this.getState();
    this.broadcast({ type: "state", state });
    return state;
  }

  clearActivity(): void {
    this.recentActivity = [];
    this.broadcast({ type: "state", state: this.getState() });
  }

  checkPermissions(): void {
    this.bridge.checkPermissions();
  }

  requestPermissions(pane: "inputMonitoring" | "accessibility" | "both"): void {
    this.bridge.requestPermissions(pane);
  }

  reconnectBridge(): void {
    this.pushActivity({
      kind: "system",
      actionSummary: "Reconnecting native HID bridge to re-verify permissions...",
    });
    this.bridge.reconnect();
  }

  private pushActivity(entry: Omit<ActivityEntry, "id" | "timestamp">): ActivityEntry {
    const full: ActivityEntry = {
      id: `act_${++this.activitySeq}_${Date.now()}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.recentActivity.unshift(full);
    if (this.recentActivity.length > MAX_ACTIVITY) {
      this.recentActivity.length = MAX_ACTIVITY;
    }
    this.broadcast({ type: "activity", entry: full });
    return full;
  }

  resolveMapping(keyId: string): { layerId: string; mapping: Mapping } | null {
    const cfg = this.configStore.get();
    const effectiveLayerId = this.getEffectiveLayerId();
    const layer = cfg.layers[effectiveLayerId];
    if (layer?.mappings[keyId]) {
      return { layerId: effectiveLayerId, mapping: layer.mappings[keyId] };
    }
    if (effectiveLayerId !== "global" && cfg.layers.global?.mappings[keyId]) {
      return { layerId: "global", mapping: cfg.layers.global.mappings[keyId] };
    }
    return null;
  }

  handleNativeEvent(event: NativeInboundEvent): void {
    switch (event.type) {
      case "ready":
        this.pushActivity({ kind: "system", actionSummary: `Native HID bridge ready (pid ${event.pid})` });
        this.bridge.checkPermissions();
        break;
      case "device_status":
        this.device = {
          connected: event.connected,
          seized: event.seized,
          product: event.product || this.device.product,
          vendorId: event.vendorId,
          productId: event.productId,
          permissionError: event.permissionError ?? null,
        };
        this.permissions.seized = event.seized;
        if (!event.connected) {
          this.parser.reset();
        }
        this.pushActivity({
          kind: "system",
          actionSummary: event.connected
            ? `${this.device.product} connected (${event.seized ? "seized" : "not seized"})`
            : `${this.device.product} disconnected`,
          error: event.permissionError ?? undefined,
        });
        this.broadcast({ type: "state", state: this.getState() });
        break;
      case "permissions":
        this.permissions = {
          accessibility: event.accessibility,
          inputMonitoring: event.inputMonitoring,
          seized: event.seized,
          message: event.message,
        };
        this.broadcast({ type: "state", state: this.getState() });
        break;
      case "frontmost_app":
        this.frontmostApp = { bundleId: event.bundleId, name: event.name };
        this.broadcast({ type: "state", state: this.getState() });
        break;
      case "hid_report":
        void this.handleHidReport(event.bytes, event.timestamp, event.rawHex);
        break;
      case "log":
        if (event.level === "error") {
          this.pushActivity({ kind: "error", error: event.message });
        }
        break;
      case "action_result":
        break;
    }
  }

  async handleHidReport(bytes: number[], timestamp = Date.now(), rawHex?: string): Promise<void> {
    const events = this.parser.feed(bytes, timestamp, rawHex);
    for (const ev of events) {
      await this.handleParsedEvent(ev);
    }
  }

  private async handleParsedEvent(event: ParsedHidEvent): Promise<void> {
    const cfg = this.configStore.get();
    const button: ButtonDefinition | null = cfg.buttons[event.keyId] ?? null;

    this.broadcast({
      type: "hid_event",
      event,
      button,
      recordMode: this.recordMode,
    });

    if (this.recordMode) {
      if (event.kind === "press") {
        this.pushActivity({
          kind: "press",
          keyId: event.keyId,
          buttonLabel: button?.label ?? "Unrecorded button",
          actionSummary: "Captured in Record Mode",
          rawHex: event.rawHex,
        });
      }
      return;
    }

    if (this.paused) {
      if (event.kind === "press") {
        this.pushActivity({
          kind: "press",
          keyId: event.keyId,
          buttonLabel: button?.label ?? event.keyId,
          actionSummary: "Ignored (Paused)",
          rawHex: event.rawHex,
        });
      }
      return;
    }

    const resolved = this.resolveMapping(event.keyId);

    if (event.kind === "release") {
      const releaseBinding = resolved?.mapping.onRelease;
      if (!releaseBinding) return;
      await this.triggerBinding(
        releaseBinding.action,
        releaseBinding.sound ?? null,
        {
          kind: "release",
          keyId: event.keyId,
          buttonLabel: button?.label ?? event.keyId,
          layerId: resolved.layerId,
          rawHex: event.rawHex,
        },
      );
      return;
    }

    const cooldownMs = button?.cooldownMs ?? 0;
    if (cooldownMs > 0) {
      const last = this.lastTriggeredAt.get(event.keyId) ?? 0;
      if (event.timestamp - last < cooldownMs) {
        return;
      }
    }
    this.lastTriggeredAt.set(event.keyId, event.timestamp);

    if (!resolved) {
      this.pushActivity({
        kind: "press",
        keyId: event.keyId,
        buttonLabel: button?.label ?? event.keyId,
        layerId: this.getEffectiveLayerId(),
        actionSummary: "Unmapped",
        rawHex: event.rawHex,
      });
      return;
    }

    await this.triggerBinding(
      resolved.mapping.action,
      resolved.mapping.sound ?? null,
      {
        kind: "action",
        keyId: event.keyId,
        buttonLabel: button?.label ?? event.keyId,
        layerId: resolved.layerId,
        rawHex: event.rawHex,
      },
    );
  }

  private async triggerBinding(
    action: Action,
    sound: SoundConfig | null,
    meta: {
      kind: "action" | "release";
      keyId?: string;
      buttonLabel?: string;
      layerId?: string;
      rawHex?: string;
    },
  ): Promise<{ ok: boolean; output?: string; error?: string }> {
    let soundName: string | undefined;
    if (sound && sound.value) {
      const soundRes = this.soundPlayer.play(sound);
      soundName = sound.value;
      if (!soundRes.ok) {
        this.pushActivity({
          kind: "error",
          keyId: meta.keyId,
          buttonLabel: meta.buttonLabel,
          error: soundRes.error,
        });
      }
    }

    const result = await this.executeAction(action);
    this.pushActivity({
      kind: result.ok ? meta.kind : "error",
      keyId: meta.keyId,
      buttonLabel: meta.buttonLabel,
      layerId: meta.layerId,
      actionSummary: summarizeAction(action),
      sound: soundName,
      rawHex: meta.rawHex,
      output: result.output,
      error: result.error,
    });
    return result;
  }

  async testAction(
    action: Action,
    sound?: SoundConfig | null,
  ): Promise<{ ok: boolean; output?: string; error?: string }> {
    const res = await this.triggerBinding(action, sound ?? null, {
      kind: "action",
      buttonLabel: "Web UI Test",
      layerId: this.getEffectiveLayerId(),
    });
    // Safety net: when testing a "hold" hotkey from the Web UI, auto-release after 1s so keys never stick
    if (res.ok && action.type === "hotkey" && action.mode === "hold") {
      setTimeout(() => {
        void this.bridge.sendHotkey(action.key, action.modifiers, "release");
      }, 1000);
    }
    return res;
  }

  async executeAction(action: Action): Promise<{ ok: boolean; output?: string; error?: string }> {
    switch (action.type) {
      case "hotkey":
        return this.bridge.sendHotkey(action.key, action.modifiers, action.mode ?? "tap");
      case "prompt":
        return this.bridge.pasteText(action.text, action.pressEnter);
      case "focus_app": {
        const res = await this.bridge.focusApp(action.bundleId);
        if (action.pinLayerId !== undefined) {
          this.setMode({ pinnedLayerId: action.pinLayerId });
        }
        return res;
      }
      case "grokbot_agent": {
        const url = buildGrokBotUrl(action.agentId, action.prompt);
        if (!url) {
          return {
            ok: false,
            error: "Invalid Grok Bot ID or link. Paste an agent ID or https://x.ai/bot/agent/<id> link.",
          };
        }
        try {
          const proc = Bun.spawn(["open", url], { stdout: "ignore", stderr: "pipe" });
          const exitCode = await proc.exited;
          if (exitCode !== 0) {
            const stderr = await new Response(proc.stderr).text();
            return { ok: false, error: stderr.trim() || `open exited with code ${exitCode}` };
          }
          return { ok: true, output: `Opened ${url}` };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
      }
      case "switch_layer": {
        const cfg = this.configStore.get();
        if (action.mode === "auto") {
          this.setMode({ pinnedLayerId: null });
          return { ok: true, output: "Switched to Auto layer" };
        }
        if (action.mode === "pin") {
          const target = action.layerId && cfg.layers[action.layerId] ? action.layerId : null;
          this.setMode({ pinnedLayerId: target });
          return { ok: true, output: target ? `Pinned layer ${target}` : "Unpinned layer" };
        }
        // cycle mode
        const candidates =
          action.cycleLayers && action.cycleLayers.length > 0
            ? action.cycleLayers.filter((id) => Boolean(cfg.layers[id]))
            : cfg.layerOrder.filter((id) => id !== "global");
        if (candidates.length === 0) {
          return { ok: false, error: "No layers available to cycle" };
        }
        const current = this.getEffectiveLayerId();
        const idx = candidates.indexOf(current);
        const nextId = candidates[(idx + 1) % candidates.length]!;
        const nextLayer = cfg.layers[nextId];
        if (nextLayer?.bundleId) {
          // Focus the app and return to Auto mode so switching apps later always auto-switches layers
          this.setMode({ pinnedLayerId: null });
          await this.bridge.focusApp(nextLayer.bundleId);
        } else {
          this.setMode({ pinnedLayerId: nextId });
        }
        return { ok: true, output: `Cycled to ${nextLayer?.name ?? nextId}` };
      }
      case "shell":
        return this.shellRunner(action.command, action.cwd);
      case "sequence": {
        const outputs: string[] = [];
        for (const step of action.steps) {
          if (step.delayMs && step.delayMs > 0) {
            await this.sleepFn(step.delayMs);
          }
          const res = await this.executeAction(step.action);
          if (res.output) outputs.push(res.output);
          if (!res.ok) {
            return {
              ok: false,
              output: outputs.join("\n") || undefined,
              error: res.error ?? "Sequence step failed",
            };
          }
        }
        return { ok: true, output: outputs.join("\n") || undefined };
      }
    }
  }
}
