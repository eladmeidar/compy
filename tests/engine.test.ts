import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConfigStore } from "../src/config";
import { buildGrokBotUrl, CompyEngine, parseGrokBotAgentId, type ShellResult } from "../src/engine";
import type { NativeBridge } from "../src/hid-bridge";
import type { SoundPlayer } from "../src/sound";
import type { HotkeyMode, ModifierKey, NativeInboundEvent, SoundConfig, WsServerMessage } from "../src/types";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

class MockBridge implements NativeBridge {
  listeners = new Set<(e: NativeInboundEvent) => void>();
  calls: Array<{ method: string; args: unknown[] }> = [];

  start(): void {}
  stop(): void {}
  reconnect(): void {
    this.calls.push({ method: "reconnect", args: [] });
  }
  onEvent(listener: (event: NativeInboundEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  emit(event: NativeInboundEvent): void {
    for (const l of this.listeners) l(event);
  }
  checkPermissions(): void {
    this.calls.push({ method: "checkPermissions", args: [] });
  }
  requestPermissions(pane: "inputMonitoring" | "accessibility" | "both"): void {
    this.calls.push({ method: "requestPermissions", args: [pane] });
  }
  async sendHotkey(key: string, modifiers: ModifierKey[], mode: HotkeyMode = "tap") {
    this.calls.push({ method: "sendHotkey", args: mode === "tap" ? [key, modifiers] : [key, modifiers, mode] });
    return { ok: true };
  }
  async pasteText(text: string, pressEnter: boolean) {
    this.calls.push({ method: "pasteText", args: [text, pressEnter] });
    return { ok: true };
  }
  async focusApp(bundleId: string) {
    this.calls.push({ method: "focusApp", args: [bundleId] });
    return { ok: true };
  }
  async setLeds(mask: number) {
    this.calls.push({ method: "setLeds", args: [mask] });
    return { ok: true };
  }
}

class MockSoundPlayer implements SoundPlayer {
  played: SoundConfig[] = [];
  play(sound: SoundConfig) {
    this.played.push(sound);
    return { ok: true };
  }
  catalog() {
    return { system: ["Pop", "Tink", "Glass"], custom: [] };
  }
}

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "compy-engine-test-"));
  tempDirs.push(dir);
  const store = new ConfigStore(join(dir, "config.json"));
  const bridge = new MockBridge();
  const sound = new MockSoundPlayer();
  const shellCalls: Array<{ command: string; cwd?: string }> = [];
  const shellRunner = async (command: string, cwd?: string): Promise<ShellResult> => {
    shellCalls.push({ command, cwd });
    return { ok: true, output: `ran:${command}` };
  };
  const sleeps: number[] = [];
  const engine = new CompyEngine(store, bridge, sound, shellRunner, async (ms) => {
    sleeps.push(ms);
  });
  engine.start();
  return { store, bridge, sound, shellCalls, sleeps, engine };
}

describe("CompyEngine", () => {
  test("resolves frontmost app layer automatically and falls back to global", async () => {
    const { store, bridge, sound, engine } = setup();

    store.upsertButton({
      keyId: "u0x04",
      label: "Yellow Key",
      type: "button",
      group: "colors",
      color: "#eab308",
      cooldownMs: 0,
    });
    store.upsertButton({
      keyId: "u0x05",
      label: "Red Key",
      type: "button",
      group: "colors",
      color: "#ef4444",
      cooldownMs: 0,
    });

    store.setMapping("global", "u0x05", {
      label: "Global Esc",
      sound: { source: "system", value: "Tink" },
      action: { type: "hotkey", key: "esc", modifiers: [] },
    });
    store.setMapping("devin", "u0x04", {
      label: "Devin Continue",
      sound: { source: "system", value: "Pop" },
      action: { type: "prompt", text: "continue", pressEnter: true },
    });

    bridge.emit({ type: "frontmost_app", bundleId: "com.exafunction.windsurf", name: "Devin" });
    expect(engine.getEffectiveLayerId()).toBe("devin");

    // Press Devin-mapped key
    await engine.handleHidReport([0, 0, 0x04, 0, 0, 0, 0, 0], 1000);
    await engine.handleHidReport([0, 0, 0, 0, 0, 0, 0, 0], 1020);
    expect(bridge.calls).toContainEqual({ method: "pasteText", args: ["continue", true] });
    expect(sound.played[0]?.value).toBe("Pop");

    // Press Global-fallback key while Devin is active
    await engine.handleHidReport([0, 0, 0x05, 0, 0, 0, 0, 0], 1050);
    await engine.handleHidReport([0, 0, 0, 0, 0, 0, 0, 0], 1060);
    expect(bridge.calls).toContainEqual({ method: "sendHotkey", args: ["esc", []] });
    expect(sound.played[1]?.value).toBe("Tink");
  });

  test("Record Mode suppresses actions and broadcasts raw HID events", async () => {
    const { store, bridge, engine } = setup();
    const messages: WsServerMessage[] = [];
    engine.subscribe((m) => messages.push(m));

    store.setMapping("global", "u0x04", {
      action: { type: "hotkey", key: "enter", modifiers: ["cmd"] },
    });

    engine.setMode({ recordMode: true });
    await engine.handleHidReport([0, 0, 0x04, 0, 0, 0, 0, 0], 1000);

    expect(bridge.calls.filter((c) => c.method === "sendHotkey")).toHaveLength(0);
    expect(messages.some((m) => m.type === "hid_event" && m.recordMode && m.event.keyId === "u0x04")).toBe(
      true,
    );
  });

  test("supports stateful switch onPress and onRelease bindings", async () => {
    const { store, bridge, sound, engine } = setup();

    store.upsertButton({
      keyId: "u0x10",
      label: "Phone Handset",
      type: "switch",
      group: "phone",
      color: "#ec4899",
      cooldownMs: 0,
    });
    store.setMapping("global", "u0x10", {
      label: "Voice Dictation",
      sound: { source: "system", value: "Glass" },
      action: { type: "hotkey", key: "d", modifiers: ["cmd", "shift"] },
      onRelease: {
        sound: { source: "system", value: "Pop" },
        action: { type: "hotkey", key: "enter", modifiers: [] },
      },
    });

    // Lift phone (press)
    await engine.handleHidReport([0, 0, 0x10, 0, 0, 0, 0, 0], 2000);
    expect(bridge.calls).toContainEqual({ method: "sendHotkey", args: ["d", ["cmd", "shift"]] });
    expect(sound.played.map((s) => s.value)).toEqual(["Glass"]);

    // Hang up phone (release)
    await engine.handleHidReport([0, 0, 0, 0, 0, 0, 0, 0], 2500);
    expect(bridge.calls).toContainEqual({ method: "sendHotkey", args: ["enter", []] });
    expect(sound.played.map((s) => s.value)).toEqual(["Glass", "Pop"]);
  });

  test("throttles roller events using cooldownMs and cycles layers + focuses apps", async () => {
    const { store, bridge, engine } = setup();

    store.upsertButton({
      keyId: "u0x20",
      label: "Roller Down",
      type: "roller",
      group: "roller",
      color: "#06b6d4",
      cooldownMs: 250,
    });
    store.setMapping("global", "u0x20", {
      label: "Cycle AI Apps",
      action: { type: "switch_layer", mode: "cycle", cycleLayers: ["devin", "grokbot", "cursor"] },
    });

    // First roll at t=1000 -> focuses devin (Auto mode, not pinned)
    await engine.handleHidReport([0, 0, 0x20, 0, 0, 0, 0, 0], 1000);
    await engine.handleHidReport([0, 0, 0, 0, 0, 0, 0, 0], 1020);
    bridge.emit({ type: "frontmost_app", bundleId: "com.exafunction.windsurf", name: "Devin" });
    expect(engine.getEffectiveLayerId()).toBe("devin");
    expect(engine.getState().pinnedLayerId).toBeNull();

    // Second roll at t=1100 (within 250ms cooldown) -> ignored
    await engine.handleHidReport([0, 0, 0x20, 0, 0, 0, 0, 0], 1100);
    await engine.handleHidReport([0, 0, 0, 0, 0, 0, 0, 0], 1120);
    expect(bridge.calls.filter((c) => c.method === "focusApp")).toHaveLength(1);

    // Third roll at t=1300 (past cooldown) -> cycles to grokbot and focuses it
    await engine.handleHidReport([0, 0, 0x20, 0, 0, 0, 0, 0], 1300);
    expect(bridge.calls.filter((c) => c.method === "focusApp").map((c) => c.args[0])).toEqual([
      "com.exafunction.windsurf",
      "com.anysphere.sand",
    ]);
  });

  test("executes multi-step sequences with delays and shell commands", async () => {
    const { bridge, shellCalls, sleeps, engine } = setup();

    const res = await engine.executeAction({
      type: "sequence",
      steps: [
        { action: { type: "focus_app", bundleId: "com.exafunction.windsurf", pinLayerId: "devin" } },
        { delayMs: 150, action: { type: "prompt", text: "run tests", pressEnter: true } },
        { delayMs: 50, action: { type: "shell", command: "echo done" } },
      ],
    });

    expect(res.ok).toBe(true);
    expect(sleeps).toEqual([150, 50]);
    expect(bridge.calls).toEqual([
      { method: "focusApp", args: ["com.exafunction.windsurf"] },
      { method: "pasteText", args: ["run tests", true] },
    ]);
    expect(shellCalls).toEqual([{ command: "echo done", cwd: undefined }]);
    expect(engine.getState().pinnedLayerId).toBe("devin");
  });

  test("parses Grok Bot agent IDs and builds deep-link URLs with optional prompts", () => {
    expect(parseGrokBotAgentId("agent_abc-123")).toBe("agent_abc-123");
    expect(parseGrokBotAgentId("https://x.ai/bot/agent/bot_xyz99")).toBe("bot_xyz99");
    expect(parseGrokBotAgentId("grokbot://app/v1/agent?id=bot_42")).toBe("bot_42");
    expect(parseGrokBotAgentId("   ")).toBeNull();

    expect(buildGrokBotUrl("https://x.ai/bot/agent/bot_xyz99")).toBe(
      "grokbot://app/v1/agent?id=bot_xyz99",
    );
    expect(buildGrokBotUrl("bot_xyz99", "summarize my inbox")).toBe(
      "grokbot://app/v1/prompt?id=bot_xyz99&text=summarize%20my%20inbox",
    );
  });

  test("supports hold and release hotkey modes for push-to-talk phone handset", async () => {
    const { store, bridge, engine } = setup();
    store.setMapping("grokbot", "u0x04", {
      label: "Voice Hold",
      action: { type: "hotkey", key: "d", modifiers: ["cmd"], mode: "hold" },
    });
    store.setMapping("grokbot", "u0x1a", {
      label: "Voice Release",
      action: { type: "hotkey", key: "d", modifiers: ["cmd"], mode: "release" },
    });
    bridge.emit({ type: "frontmost_app", bundleId: "com.anysphere.sand", name: "Grok Bot" });

    // Pick up phone (u0x04)
    await engine.handleHidReport([0, 0, 0x04, 0, 0, 0, 0, 0], 1000);
    await engine.handleHidReport([0, 0, 0, 0, 0, 0, 0, 0], 1020);
    // Hang up phone (u0x1a)
    await engine.handleHidReport([0, 0, 0x1a, 0, 0, 0, 0, 0], 3000);

    expect(bridge.calls).toEqual([
      { method: "sendHotkey", args: ["d", ["cmd"], "hold"] },
      { method: "sendHotkey", args: ["d", ["cmd"], "release"] },
    ]);
  });
});
