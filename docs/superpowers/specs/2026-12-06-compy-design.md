# Compy — COMFY-5 USB Keyboard AI Agent Controller Design

**Date:** 2026-12-06  
**Workspace:** `/Users/eladm/projects/compy`  
**Target OS:** macOS (Apple Silicon / Sequoia, Darwin 24.6.0)  
**Target Hardware:** `COMFY-5 USB Keyboard` (`VendorID: 0xFFFE`, `ProductID: 0x0101`, USB HID Boot Protocol Keyboard, UsagePage `0x01`, Usage `0x06`)

---

## 1. Goal & Scope

Turn a connected **COMFY-5 USB toddler keyboard** into a tactile, programmable macro/control surface for AI agent harnesses on macOS — specifically **Devin** (`com.exafunction.windsurf`), **Grok Bot** (`com.anysphere.sand`), and **Cursor** (`com.todesktop.230313mzl4w4u92`), plus arbitrary macOS apps and custom layers.

Core capabilities:
1. **Exclusive hardware capture** of ONLY the COMFY-5 keyboard so presses never type stray characters into active apps, while the user's primary Mac keyboard works normally.
2. **Interactive button recording** in a local Web UI to discover and label every physical button, stateful switch (e.g., telephone handset), and roller/picker wheel on the Comfy-5, capturing raw USB HID boot keyboard reports.
3. **Rich actions + sound effects**: hotkeys, clipboard-safe prompt macros, app focusing, layer switching/pinning, shell/AppleScript commands, multi-step sequences, and optional sound effects played alongside each trigger.
4. **Auto + manual layer switching**: automatically follows the frontmost app with a `global` fallback layer, while also supporting dedicated Comfy buttons to focus apps or pin/cycle layers.

---

## 2. System Architecture

Two tightly-scoped components communicating over **newline-delimited JSON (NDJSON)** on stdin/stdout:

```
[COMFY-5 USB Keyboard (0xFFFE:0x0101)]
        │  IOKit IOHIDManager (kIOHIDOptionsTypeSeizeDevice)
        ▼
┌──────────────────────────────────────────────────────────┐
│ native/compy-hid  (Compiled Swift executable)            │
│ • Exclusive HID capture & raw 8-byte report diffing      │
│ • Hot-plug connect / disconnect detection                │
│ • NSWorkspace frontmost-app observer                     │
│ • CGEvent hotkey & scroll/key synthesis                  │
│ • Clipboard-preserving paste_text (NSPasteboard + Cmd+V) │
│ • App activation (NSWorkspace / NSRunningApplication)    │
│ • TCC permission probing (Input Monitoring/Accessibility)│
└───────────────────────────┬──────────────────────────────┘
                            │ NDJSON (stdin / stdout)
                            ▼
┌──────────────────────────────────────────────────────────┐
│ src/  (Bun + TypeScript Daemon & Server)                 │
│ • HID event interpreter (button / switch / roller)       │
│ • Per-button cooldown/throttle & release handling        │
│ • Layer resolver (Pinned > Frontmost App > Global)       │
│ • Action runner (native IPC + shell + sequences)         │
│ • Non-blocking sound player (system & custom audio)      │
│ • Atomic JSON config store (data/config.json)            │
│ • Local HTTP + WebSocket server (127.0.0.1:4111)         │
└───────────────────────────┬──────────────────────────────┘
                            │ REST API + Live WebSocket
                            ▼
┌──────────────────────────────────────────────────────────┐
│ web/  (Local Web UI @ http://127.0.0.1:4111)             │
│ • Status bar (USB, Permissions, Active App/Layer, Pause) │
│ • Live Record Mode & physical button catalog             │
│ • Per-layer visual pad & action/sound editor             │
│ • Live activity log & one-click action/sound test        │
└──────────────────────────────────────────────────────────┘
```

---

## 3. Native Bridge (`native/compy-hid`)

A single Swift file (`native/compy-hid.swift`) compiled to `native/compy-hid` with `swiftc -O`.

### 3.1 Exclusive HID Capture & Raw Report Streaming
- Matches `IOHIDManager` strictly on `{ kIOHIDVendorIDKey: vendorId, kIOHIDProductIDKey: productId }` (defaults `0xFFFE` / `0x0101`, passed via CLI flags `--vid` / `--pid`).
- Opens matched devices with `kIOHIDOptionsTypeSeizeDevice` so macOS suppresses COMFY-5 keystrokes from entering the normal event stream.
- Registers `IOHIDDeviceRegisterInputReportCallback` for the 8-byte USB HID boot keyboard report `[modifiers, reserved, k1, k2, k3, k4, k5, k6]` and streams every raw report directly to the Bun daemon as `{ type: "hid_report", bytes: number[], rawHex: string, timestamp: number }`.
- `src/hid-parser.ts` (in TypeScript, fully unit-tested) diffs consecutive 8-byte reports into structured `press` and `release` transitions:
  - **Canonical `keyId` format**:
    - Single usage without modifiers: `u0x<hex>` (e.g., `u0x04`).
    - Usage(s) with modifiers: `m0x<modHex>+u0x<hex>` (sorted, joined by `+`, e.g., `m0x02+u0x1e`).
    - Modifier-only press (if a Comfy button emits only a modifier bit): `m0x<modHex>`.
  - Handles non-standard toddler keyboard quirks cleanly in TypeScript (e.g., a roller sending repeated identical reports without an intervening all-zero release report).
- Supports hot-plugging (`device_matching` / `device_removal` callbacks) without restarting the daemon.

### 3.2 Native OS Automation & Frontmost App Tracking
- Subscribes to `NSWorkspace.shared.notificationCenter` (`didActivateApplicationNotification`) and emits `frontmost_app` (`{ bundleId, name }`) immediately on startup and whenever focus changes.
- Accepts stdin NDJSON commands:
  - `check_permissions`: reports `{ accessibility: AXIsProcessTrusted(), inputMonitoring: <seize ok / IOHIDCheckAccess> }`.
  - `send_hotkey`: `{ id, key, modifiers }` — maps key name (`a`-`z`, `0`-`9`, `enter`, `esc`, `tab`, `space`, `backspace`, `delete`, `up`, `down`, `left`, `right`, `f1`-`f12`, etc.) to macOS virtual keycode and posts keyDown + keyUp `CGEvent`s.
  - `paste_text`: `{ id, text, pressEnter, restoreDelayMs }` — saves current `NSPasteboard.general` string/items, writes `text`, dispatches `Cmd+V`, optionally waits `40ms` and dispatches `Return`, then restores the previous clipboard after `restoreDelayMs` (default `180ms`).
  - `focus_app`: `{ id, bundleId }` — activates running app via `NSRunningApplication.runningApplications(withBundleIdentifier:)` or launches it via `NSWorkspace.shared.openApplication`.
  - `set_leds`: `{ id, mask }` — writes a 1-byte HID output report (bits 0..2) to toggle COMFY-5 LEDs if wired on the hardware.

---

## 4. Button Types, Roller Support & Mapping Schema

Stored in `data/config.json` (written atomically via temp file + rename).

### 4.1 Physical Button Definition (`buttons[keyId]`)
Each recorded physical control has:
- `keyId`: canonical HID signature (e.g., `u0x1e`, `m0x02+u0x04`)
- `label`: user-assigned friendly name (e.g., `"Red Button"`, `"Phone Handset"`, `"Roller Up"`, `"Roller Down"`)
- `type`: `"button"` | `"switch"` | `"roller"`
  - **`button`** (default): momentary press — triggers `onPress` mapping once per physical press (ignores key-repeat while held).
  - **`switch`**: stateful control (e.g., telephone receiver picked up / placed down) — supports BOTH `onPress` (e.g., pick up phone) and optional `onRelease` (e.g., hang up phone).
  - **`roller`**: picker/wheel control — enforces a configurable `cooldownMs` (default `200ms`) throttle so fast spinning triggers at a controlled rate instead of flooding macros, and optionally supports `rollerGroup` (pairing two directions like Up/Down visually in the UI).
- `group`: visual category for organizing the UI board (`"colors"`, `"characters"`, `"piano"`, `"phone"`, `"roller"`, `"special"`, `"other"`)
- `color`: hex accent color for the UI tile
- `cooldownMs`: optional per-button throttle in milliseconds (default `0` for `button`/`switch`, `200` for `roller`)
- `rawHex`: last observed 8-byte HID report hex for diagnostics

### 4.2 Layers & Resolution
Pre-seeded layers in `data/config.json`:
- `global` (`bundleId: null`, always fallback)
- `devin` (`name: "Devin"`, `bundleId: "com.exafunction.windsurf"`)
- `grokbot` (`name: "Grok Bot"`, `bundleId: "com.anysphere.sand"`)
- `cursor` (`name: "Cursor"`, `bundleId: "com.todesktop.230313mzl4w4u92"`)
- Users can add/edit/delete additional custom layers (either bound to a `bundleId` or manual-only).

**Resolution order on `hid_press` (or `hid_release` for `switch`):**
1. If daemon is in **Record Mode** → emit raw HID event to Web UI only; **never execute actions**.
2. If daemon is **Paused** → ignore execution (still log press to UI as paused).
3. Apply per-button `cooldownMs` throttle if configured.
4. Determine effective layer:
   - If `pinnedLayerId` is set → check `layers[pinnedLayerId]`.
   - Else → find layer matching current `frontmostApp.bundleId`.
5. Look up mapping for `(keyId, trigger: "press" | "release")` in the effective layer; if absent, fall back to `layers.global`.
6. If found:
   - Fire optional `sound` immediately (non-blocking).
   - Execute `action` (or `sequence` of actions).
   - Broadcast execution result to Web UI activity log.

### 4.3 Action Types & Sound Effects
Every mapping entry has:
```ts
type Mapping = {
  label?: string;          // Short description shown on tile, e.g. "Approve"
  sound?: {
    source: "system" | "file";
    value: string;         // e.g. "Pop" (from /System/Library/Sounds) or "/path/to/sound.wav"
    volume?: number;       // 0.0 - 1.0 (default 0.8)
  } | null;
  action: Action;          // Action to run on press
  onRelease?: {            // Optional, primarily for type === "switch"
    sound?: Mapping["sound"];
    action: Action;
  };
};
```

Supported `Action` union:
1. `{ type: "hotkey", key: string, modifiers: ("cmd" | "ctrl" | "opt" | "shift")[] }`
2. `{ type: "prompt", text: string, pressEnter: boolean }`
3. `{ type: "focus_app", bundleId: string, pinLayerId?: string | null }`
4. `{ type: "switch_layer", mode: "pin" | "auto" | "cycle", layerId?: string, cycleLayers?: string[] }` *(great for mapping the roller/picker wheel to cycle through Devin → Grok Bot → Cursor!)*
5. `{ type: "shell", command: string, cwd?: string }` *(executes via `/bin/zsh -lc`, captures stdout/stderr with a 15s timeout)*
6. `{ type: "sequence", steps: Array<{ action: Action, delayMs?: number }> }`

### 4.4 Sound Playback Engine (`src/sound.ts`)
- Discovers built-in macOS sounds from `/System/Library/Sounds/*.aiff` automatically (`Basso`, `Blow`, `Bottle`, `Frog`, `Funk`, `Glass`, `Hero`, `Morse`, `Ping`, `Pop`, `Purr`, `Sosumi`, `Submarine`, `Tink`) plus any user audio files placed in `sounds/` (`.aiff`, `.wav`, `.mp3`, `.m4a`).
- Plays via `Bun.spawn(["afplay", "-v", String(volume), path])` fire-and-forget so sound playback never blocks hotkey/macro execution.

---

## 5. Local Web UI (`web/`, served on `http://127.0.0.1:4111`)

Clean, fast, dark-themed single-page web app served directly by `Bun.serve` with live WebSocket (`/ws`) and JSON REST API (`/api/*`).

### Key Views & Controls
1. **Top Status Bar**:
   - USB badge (`COMFY-5 Connected & Seized` / `Connected (Not Seized)` / `Disconnected`).
   - macOS Permission badges (`Input Monitoring`, `Accessibility`) with copyable/clickable setup instructions if either is missing.
   - Live **Frontmost App** & **Active Layer** pill (`Auto: Devin` or `Pinned: Cursor` with one-click `Unpin`).
   - Global **Pause / Resume** switch and **Record Mode** toggle button.
2. **Record Mode Drawer / Modal**:
   - When Record Mode is active, pressing any physical key on the COMFY-5 immediately displays its raw HID report (`rawHex`), canonical `keyId`, and whether it is a `press` or `release` (making it obvious right away how the roller and phone handset behave!).
   - Lets the user immediately name the button, choose its **type** (`Button` / `Switch` / `Roller`), pick a **group** & **color**, set `cooldownMs` (for roller), and save — or jump straight to editing an already-recorded button.
3. **Layer Tabs & Visual Button Pad**:
   - Tabs: `Global`, `Devin`, `Grok Bot`, `Cursor`, plus `+ Layer`.
   - Buttons grouped by category (`Colors`, `Characters`, `Piano`, `Phone`, `Roller`, `Other`).
   - Each tile displays: button name, type badge (`SW` / `ROL`), assigned action summary (showing inherited `Global` badge in muted style if not overridden), and sound icon if a sound effect is attached.
   - **Live feedback**: tiles flash in real time when the physical Comfy button is pressed!
4. **Action & Sound Inspector Panel**:
   - Click any tile to edit its mapping for the selected layer (or clear override to inherit from Global).
   - Action type selector + quick **Agent Presets** (e.g., *Focus Devin*, *Focus Grok Bot*, *Focus Cursor*, *Cycle Layers*, *Esc / Stop*, *Cmd+Enter / Submit*, *New Session*, *Prompt Macro*).
   - Sound effect picker (system sounds + custom `sounds/` files), volume slider, and **Preview Sound** button.
   - **Test Action** button to trigger the mapping directly from the UI without pressing the hardware.
5. **Live Activity Log**:
   - Scrollable real-time feed showing timestamp, raw `keyId`, resolved button name, active layer, action executed, sound played, and shell stdout/errors.

---

## 6. Project Structure & Scripts

```
/Users/eladm/projects/compy/
├── package.json
├── tsconfig.json
├── native/
│   ├── compy-hid.swift        # IOKit HID seize + CGEvent + NSWorkspace + NSPasteboard
│   └── compy-hid              # Compiled arm64 binary (gitignored, built via script)
├── src/
│   ├── index.ts               # CLI entry & daemon lifecycle
│   ├── types.ts               # Shared TypeScript types for config, HID, IPC, WS
│   ├── config.ts              # Atomic config loader/saver + starter defaults
│   ├── hid-parser.ts          # 8-byte HID report diffing & canonical keyId formatter
│   ├── hid-bridge.ts          # Spawns & manages native/compy-hid NDJSON IPC
│   ├── engine.ts              # Button type/cooldown handling, layer resolver, dispatcher
│   ├── sound.ts               # System + custom sound discovery & afplay runner
│   ├── server.ts              # Bun.serve HTTP API + WebSocket + static web/
│   └── service.ts             # LaunchAgent plist generator (install/uninstall)
├── web/
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── sounds/                    # Optional folder for custom user audio clips
├── data/
│   └── config.json            # Runtime user mappings (auto-created, gitignored)
├── tests/
│   ├── engine.test.ts         # Layer resolution, cooldowns, switches, roller, sequences
│   ├── config.test.ts         # Persistence & default seeding
│   └── hid-parser.test.ts     # 8-byte HID report edge-detection & keyId formatting
└── docs/superpowers/specs/
    └── 2026-12-06-compy-design.md
```

**Scripts (`package.json`):**
- `bun run build:native` — compiles `native/compy-hid.swift`
- `bun run start` — ensures native binary is built, starts daemon + Web UI on `http://127.0.0.1:4111`
- `bun test` — runs all unit tests
- `bun run service:install` / `bun run service:uninstall` — manages optional macOS `LaunchAgent`

---

## 7. Error Handling & Verification Plan

- **Permissions**: If `IOHIDManagerOpen` returns `kIOReturnNotPermitted`, `compy-hid` falls back to non-seized observation (or reports the exact permission error) and surfaces a clear banner in the Web UI telling the user to enable **Input Monitoring** and **Accessibility** for the terminal/runtime in System Settings.
- **Process resilience**: `hid-bridge.ts` automatically restarts `compy-hid` with exponential backoff if it exits unexpectedly, and cleanly terminates the child process on `SIGINT`/`SIGTERM`.
- **Verification**:
  1. Unit tests (`bun test`) for HID report parsing, canonical `keyId`s, button/switch/roller cooldown behavior, Auto/Pinned/Global layer resolution, sound dispatch, and action sequences.
  2. Live hardware smoke test against the connected `COMFY-5 USB Keyboard` (`0xFFFE:0x0101`) verifying detection, seizing, and raw HID report capture.
  3. Browser verification of the Web UI at `http://127.0.0.1:4111` confirming live WebSocket status, recording flow, layer editing, sound preview, and action testing.
