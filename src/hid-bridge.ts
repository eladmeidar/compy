import type {
  HotkeyMode,
  ModifierKey,
  NativeInboundEvent,
  NativeOutboundCommand,
} from "./types";

export interface NativeBridge {
  start(): void;
  stop(): void;
  reconnect(): void;
  onEvent(listener: (event: NativeInboundEvent) => void): () => void;
  checkPermissions(): void;
  requestPermissions(pane: "inputMonitoring" | "accessibility" | "both"): void;
  sendHotkey(
    key: string,
    modifiers: ModifierKey[],
    mode?: HotkeyMode,
  ): Promise<{ ok: boolean; error?: string }>;
  pasteText(
    text: string,
    pressEnter: boolean,
    restoreDelayMs?: number,
  ): Promise<{ ok: boolean; error?: string }>;
  focusApp(bundleId: string): Promise<{ ok: boolean; error?: string }>;
  setLeds(mask: number): Promise<{ ok: boolean; error?: string }>;
}

interface PendingCommand {
  resolve: (res: { ok: boolean; error?: string }) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class ProcessHidBridge implements NativeBridge {
  private proc: ReturnType<typeof Bun.spawn> | null = null;
  private listeners = new Set<(event: NativeInboundEvent) => void>();
  private pending = new Map<string, PendingCommand>();
  private stopped = false;
  private restartDelayMs = 500;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private cmdCounter = 0;

  constructor(
    private readonly binaryPath: string,
    private readonly vendorId: number,
    private readonly productId: number,
  ) {}

  onEvent(listener: (event: NativeInboundEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: NativeInboundEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  start(): void {
    this.stopped = false;
    this.spawnChild();
  }

  stop(): void {
    this.stopped = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    this.rejectAllPending("Bridge stopped");
    if (this.proc) {
      try {
        this.proc.kill();
      } catch {
        // Already exited
      }
      this.proc = null;
    }
  }

  reconnect(): void {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    this.restartDelayMs = 500;
    this.rejectAllPending("Reconnecting native HID bridge");
    const oldProc = this.proc;
    this.proc = null;
    if (oldProc) {
      try {
        oldProc.kill();
      } catch {
        // Already exited
      }
    }
    if (!this.stopped) {
      setTimeout(() => {
        if (!this.stopped && !this.proc) {
          this.spawnChild();
        }
      }, 150);
    }
  }

  private spawnChild(): void {
    if (this.stopped) return;

    const args = [
      this.binaryPath,
      "--vid",
      `0x${this.vendorId.toString(16)}`,
      "--pid",
      `0x${this.productId.toString(16)}`,
    ];

    try {
      this.proc = Bun.spawn(args, {
        stdin: "pipe",
        stdout: "pipe",
        stderr: "pipe",
      });
    } catch (err) {
      this.emit({
        type: "log",
        level: "error",
        message: `Failed to spawn compy-hid: ${err instanceof Error ? err.message : String(err)}`,
      });
      this.scheduleRestart();
      return;
    }

    const currentProc = this.proc;
    this.readStream(currentProc.stdout as ReadableStream<Uint8Array>, false);
    this.readStream(currentProc.stderr as ReadableStream<Uint8Array>, true);

    currentProc.exited.then((code) => {
      if (this.proc === currentProc) {
        this.proc = null;
      }
      this.rejectAllPending(`Native helper exited (${code})`);
      if (!this.stopped) {
        this.emit({
          type: "log",
          level: "warn",
          message: `compy-hid exited with code ${code}; restarting in ${this.restartDelayMs}ms`,
        });
        this.scheduleRestart();
      }
    });
  }

  private scheduleRestart(): void {
    if (this.stopped || this.restartTimer) return;
    const delay = this.restartDelayMs;
    this.restartDelayMs = Math.min(5000, this.restartDelayMs * 2);
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      this.spawnChild();
    }, delay);
  }

  private async readStream(stream: ReadableStream<Uint8Array>, isStderr: boolean): Promise<void> {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newlineIdx = buffer.indexOf("\n");
        while (newlineIdx !== -1) {
          const line = buffer.slice(0, newlineIdx).trim();
          buffer = buffer.slice(newlineIdx + 1);
          if (line) {
            if (isStderr) {
              this.emit({ type: "log", level: "warn", message: `[compy-hid] ${line}` });
            } else {
              this.handleLine(line);
            }
          }
          newlineIdx = buffer.indexOf("\n");
        }
      }
    } catch {
      // Stream closed on shutdown
    }
  }

  private handleLine(line: string): void {
    let parsed: NativeInboundEvent;
    try {
      parsed = JSON.parse(line) as NativeInboundEvent;
    } catch {
      this.emit({ type: "log", level: "warn", message: `[compy-hid] non-JSON: ${line}` });
      return;
    }

    if (parsed.type === "ready") {
      this.restartDelayMs = 500;
    }

    if (parsed.type === "action_result") {
      const pending = this.pending.get(parsed.id);
      if (pending) {
        clearTimeout(pending.timer);
        this.pending.delete(parsed.id);
        pending.resolve({ ok: parsed.ok, error: parsed.error });
      }
    }

    this.emit(parsed);
  }

  private rejectAllPending(reason: string): void {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.resolve({ ok: false, error: reason });
      this.pending.delete(id);
    }
  }

  private sendRaw(cmd: NativeOutboundCommand): boolean {
    if (!this.proc || !this.proc.stdin || typeof this.proc.stdin === "number") {
      return false;
    }
    try {
      this.proc.stdin.write(JSON.stringify(cmd) + "\n");
      this.proc.stdin.flush();
      return true;
    } catch {
      return false;
    }
  }

  private sendWithAck(
    cmdFactory: (id: string) => NativeOutboundCommand,
    timeoutMs = 5000,
  ): Promise<{ ok: boolean; error?: string }> {
    const id = `cmd_${++this.cmdCounter}_${Date.now()}`;
    const cmd = cmdFactory(id);
    if (!this.sendRaw(cmd)) {
      return Promise.resolve({ ok: false, error: "Native HID bridge is not running" });
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, error: `Command ${cmd.type} timed out` });
      }, timeoutMs);
      this.pending.set(id, { resolve, timer });
    });
  }

  checkPermissions(): void {
    this.sendRaw({ type: "check_permissions" });
  }

  requestPermissions(pane: "inputMonitoring" | "accessibility" | "both"): void {
    this.sendRaw({ type: "request_permissions", pane });
  }

  sendHotkey(
    key: string,
    modifiers: ModifierKey[],
    mode: HotkeyMode = "tap",
  ): Promise<{ ok: boolean; error?: string }> {
    return this.sendWithAck((id) => ({
      type: "send_hotkey",
      id,
      key,
      modifiers,
      mode,
    }));
  }

  pasteText(
    text: string,
    pressEnter: boolean,
    restoreDelayMs = 180,
  ): Promise<{ ok: boolean; error?: string }> {
    return this.sendWithAck((id) => ({
      type: "paste_text",
      id,
      text,
      pressEnter,
      restoreDelayMs,
    }));
  }

  focusApp(bundleId: string): Promise<{ ok: boolean; error?: string }> {
    return this.sendWithAck((id) => ({
      type: "focus_app",
      id,
      bundleId,
    }));
  }

  setLeds(mask: number): Promise<{ ok: boolean; error?: string }> {
    return this.sendWithAck((id) => ({
      type: "set_leds",
      id,
      mask,
    }));
  }
}
