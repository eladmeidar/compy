# Compy

Turn a **COMFY-5 USB toddler keyboard** into a programmable, tactile macOS control deck for AI coding agents (**Devin**, **Grok Bot**, **Cursor**, and any macOS app).

Compy exclusively captures raw USB HID input from the COMFY-5 without interfering with your primary Mac keyboard, maps every physical button, switch, and roller to hotkeys, prompt macros, app switches, Grok Bot agent deep-links, shell commands, multi-step sequences, and sound effects — all configured through an interactive **Comfy-5 visual hardware Web UI**.

---

## Features

- **Zero key leakage on macOS Sequoia**: Pairs `IOKit` raw HID device capture (`VID 0xFFFE`, `PID 0x0101`) with a HID-correlated `CGEventTap` so COMFY-5 presses never type stray characters into your editor, while your regular Mac keyboard stays 100% untouched.
- **Interactive COMFY-5 Hardware Web UI (`http://127.0.0.1:4111`)**:
  - Sculpted SVG replica of the real COMFY-5 layout (with a Grid View toggle) that flashes live when you press physical buttons.
  - Live **Record Buttons** mode showing raw 8-byte HID reports and canonical key IDs.
  - Built-in **macOS Permissions Walkthrough** with auto-detected host app, native prompt triggers, Finder reveal, and in-place HID reconnect.
  - **Installed Mac App Picker** (auto-discovers `/Applications` by human name — no memorizing bundle IDs).
- **App-Aware Layers + Manual Override**: Automatically switches mappings when **Devin**, **Grok Bot**, or **Cursor** is focused (with **Global** fallback), or pin/cycle layers manually with the roller.
- **Reusable Templates**: Load built-in workflows (**Agentic Dev Lifecycle: Plan → Build → Test → Review → Open PR → Merge PR**, **Multi-Agent Conductor**) in **Keep My Mappings (Merge)** or **Replace** mode, or save your own layout as a template.
- **Sound Effects**: Play macOS system sounds or custom audio clips non-blocking alongside every action (ships with 22 CC0 real animal sounds in `sounds/`).
- **Direct Grok Bot Deep-Linking**: Jump straight to any specific Grok Bot agent (`grokbot://app/v1/agent?id=...`) or open it with a prompt (`grokbot://app/v1/prompt?id=...&text=...`).

---

## Quick Start

### Requirements
- macOS (tested on Apple Silicon / macOS 15 Sequoia)
- [Bun](https://bun.sh) (`>= 1.2`)
- Xcode Command Line Tools (`swiftc`) for compiling `native/compy-hid.swift`
- A connected **COMFY-5 USB Keyboard** (`VID 0xFFFE`, `PID 0x0101`)

### Run

```bash
git clone git@github.com:eladmeidar/compy.git
cd compy
bun install
bun run build:native
bun run start
```

Open **http://127.0.0.1:4111** in your browser.

### One-Time macOS Permissions
Click **Permissions** in the top bar to open the guided walkthrough:
1. Enable **Input Monitoring** for the host app running Compy (e.g., Terminal, Warp, or Devin).
2. Enable **Accessibility** for the same app (required for `CGEvent` hotkeys, clipboard-safe pasting, and COMFY-5 keystroke suppression).
3. Click **Reconnect HID & Verify** (or restart the host app once if macOS prompts to Quit & Reopen).

### Optional: Auto-Start at Login (`launchd`)

```bash
bun run service:install    # Installs ~/Library/LaunchAgents/com.compy.daemon.plist
bun run service:uninstall  # Removes the LaunchAgent
```

---

## COMFY-5 Hardware & USB HID Specification

Verified via macOS `ioreg` and `hidutil` against a live **COMFY-5 USB Keyboard**.

### USB Device Identity

| Property | Value |
|---|---|
| Product Name (`kUSBProductString`) | `COMFY-5 USB Keyboard` |
| Vendor ID (`idVendor`) | `0xFFFE` (`65534`) |
| Product ID (`idProduct`) | `0x0101` (`257`) |
| Device Version (`bcdDevice`) | `0x0101` (`257`) |
| USB Interface Class / SubClass / Protocol | `3` (HID) / `1` (Boot Interface) / `1` (Keyboard) |
| Primary Usage Page / Usage | `0x01` (Generic Desktop) / `0x06` (Keyboard) |
| Max Input Report Size | `8` bytes |
| Max Feature Report Size | `0` bytes |
| Polling Report Interval | `8000` µs (125 Hz) |

### Raw USB HID Report Descriptor

Raw descriptor bytes observed on the device:

```hex
05 01 09 06 A1 01
  05 07 19 E0 29 E7 15 00 25 01 75 01 95 08 81 02
  95 01 75 08 81 01
  95 03 75 01 05 08 19 01 29 03 91 02
  95 05 75 01 91 01
  95 06 75 08 26 FF 00 05 07 19 00 29 91 81 00
C0
```

Decoded structure:
- **Input Report (8 bytes — Host ← COMFY-5)**:
  - **Byte 0**: Modifier bitmask (`Usage Page 0x07`, Usages `0xE0..0xE7` — L/R Ctrl, Shift, Alt, GUI)
  - **Byte 1**: Reserved (`0x00`)
  - **Bytes 2–7**: Up to 6 simultaneous active key usage codes (`Usage Page 0x07`, Usages `0x00..0x91`)
  - On release, the keyboard sends an all-zero report: `00 00 00 00 00 00 00 00`.
- **Output Report (1 byte — Host → COMFY-5)**:
  - **Bits 0–2**: 3 LED bits (`Usage Page 0x08`, Usages `0x01..0x03` — Num Lock, Caps Lock, Scroll Lock)
  - **Bits 3–7**: 5 constant padding bits

---

## Complete COMFY-5 Physical Key Map

All 23 physical inputs on the COMFY-5 emit standard USB HID Usage Page `0x07` keyboard codes (no modifiers set in Byte 0):

| Physical Zone | Physical Control | Canonical `keyId` | HID Usage Hex | Standard QWERTY Key | Behavior Notes |
|---|---|---|---|---|---|
| **Top Edge** | Red Ribbed Roller | `u0x1d` | `0x1D` | `Z` | Repeated bursts when spun; configure `type: "roller"` with `cooldownMs` (e.g. `250`) |
| **Top Edge** | Orange Triangle Hand | `u0x0c` | `0x0C` | `I` | Momentary button (top-right corner) |
| **Left — Phone** | Phone Handset **Up** (Lift) | `u0x04` | `0x04` | `A` | Emits discrete code when lifted from cradle |
| **Left — Phone** | Phone Handset **Down** (Hang up) | `u0x1a` | `0x1A` | `W` | Emits discrete code when placed back in cradle |
| **Left — Characters** | `g1` (Snail, top) | `u0x0d` | `0x0D` | `J` | Round teal character button #1 |
| **Left — Characters** | `g2` (Bear) | `u0x0b` | `0x0B` | `H` | Round teal character button #2 |
| **Left — Characters** | `g3` (Dog) | `u0x0a` | `0x0A` | `G` | Round teal character button #3 |
| **Left — Characters** | `g4` (Elephant) | `u0x09` | `0x09` | `F` | Round teal character button #4 |
| **Left — Characters** | `g5` (Boy, bottom) | `u0x07` | `0x07` | `D` | Round teal character button #5 |
| **Center Wheel** | Piano (top arc) | `u0x08` | `0x08` | `E` | Top curved wedge of center wheel |
| **Center Wheel** | Horn / Trumpet (left wedge) | `u0x1c` | `0x1C` | `Y` | Left wedge of center wheel |
| **Center Wheel** | Drum (center bullseye) | `u0x18` | `0x18` | `U` | Center circular button |
| **Center Wheel** | Flute (right wedge) | `u0x15` | `0x15` | `R` | Right wedge of center wheel |
| **Center Wheel** | Long Bottom (bottom arc) | `u0x17` | `0x17` | `T` | Bottom curved arc of center wheel |
| **Right — Weather** | Sun (top oval) | `u0x12` | `0x12` | `O` | Tilted yellow oval |
| **Right — Weather** | Moon (middle oval) | `u0x0f` | `0x0F` | `L` | Dark-blue oval |
| **Right — Weather** | Cloud (bottom oval) | `u0x16` | `0x16` | `S` | Tilted sky-blue oval |
| **Bottom Strip (L → R)** | 1. Purple (far left) | `u0x1b` | `0x1B` | `X` | Rainbow key #1 |
| **Bottom Strip (L → R)** | 2. Orange | `u0x06` | `0x06` | `C` | Rainbow key #2 |
| **Bottom Strip (L → R)** | 3. Green | `u0x19` | `0x19` | `V` | Rainbow key #3 |
| **Bottom Strip (L → R)** | 4. Blue | `u0x05` | `0x05` | `B` | Rainbow key #4 |
| **Bottom Strip (L → R)** | 5. Yellow | `u0x11` | `0x11` | `N` | Rainbow key #5 |
| **Bottom Strip (L → R)** | 6. Red (far right) | `u0x0e` | `0x0E` | `K` | Rainbow key #6 |

---

## Architecture & Key Mapping Protocol

```
[COMFY-5 USB Keyboard (0xFFFE:0x0101)]
        │  IOKit IOHIDManager + HID-correlated CGEventTap suppression
        ▼
┌──────────────────────────────────────────┐
│ native/compy-hid  (Compiled Swift CLI)   │
│ • Raw 8-byte HID input report streaming  │
│ • Real-time NSWorkspace frontmost app    │
│ • CGEvent hotkeys & clipboard-safe paste │
│ • App activation (by bundle ID or name)  │
└───────────────────┬──────────────────────┘
                    │ NDJSON over stdin / stdout
                    ▼
┌──────────────────────────────────────────┐
│ src/  (Bun + TypeScript Daemon)          │
│ • hid-parser.ts  (8-byte report diffing) │
│ • engine.ts      (layers, cooldowns, run)│
│ • config.ts      (atomic data/config.json)
│ • templates.ts   (merge/replace presets) │
│ • sound.ts       (non-blocking afplay)   │
│ • server.ts      (HTTP + WS :4111)       │
└───────────────────┬──────────────────────┘
                    │ REST + WebSocket (/ws)
                    ▼
┌──────────────────────────────────────────┐
│ web/  (Local Comfy-5 Console UI)         │
└──────────────────────────────────────────┘
```

### 1. Canonical `keyId` & Edge Detection (`src/hid-parser.ts`)

Every incoming 8-byte HID report `[mod, reserved, k1, k2, k3, k4, k5, k6]` is parsed as follows:
1. Usage codes `< 0x04` (`0x00` No Event, `0x01` RollOver, `0x02` POSTFail, `0x03` Undefined) are ignored.
2. Active usages are deduplicated and sorted ascending.
3. Canonical `keyId` format:
   - Single key, no modifiers: `u0x<hex2>` (e.g. `u0x12`)
   - Multi-key chord: `u0x<hex2>+u0x<hex2>` (sorted)
   - With modifiers: `m0x<modHex2>+u0x<hex2>` (e.g. `m0x02+u0x1e`)
   - Modifier-only press: `m0x<modHex2>`
4. Consecutive identical reports are deduplicated; transitions emit `press` and/or `release` events. Direct key-to-key transitions without an intervening all-zero report emit `release(prev)` followed by `press(next)`.

### 2. macOS Sequoia Exclusive Suppression (`native/compy-hid.swift`)

On macOS 15 Sequoia, `IOHIDDeviceOpen(device, kIOHIDOptionsTypeSeizeDevice)` on standard USB Boot Protocol keyboards returns `kIOReturnNotPrivileged` (`0xE00002C1`) for non-root processes even when Input Monitoring is granted.

Compy handles this natively with zero `sudo` or third-party kernel/DriverKit extensions:
1. Attempts `kIOHIDOptionsTypeSeizeDevice` first.
2. When `kIOReturnNotPrivileged` occurs, opens the COMFY-5 with `kIOHIDOptionsTypeNone` (receiving raw 8-byte HID reports exclusively from `VID 0xFFFE / PID 0x0101`) and installs a head-inserted `CGEventTap` (`keyDown`, `keyUp`, `flagsChanged`).
3. Every COMFY-5 HID report updates the active macOS `CGKeyCode` set (plus an `80ms` release grace window). Matching events are swallowed (`return nil`) before any app receives them.
4. Synthetic `CGEvent`s posted by Compy's own `send_hotkey` and `paste_text` actions are tagged with `eventSourceUserData = 0x434F4D505901` so they pass through untouched.

### 3. Native Bridge NDJSON Protocol (`stdin` / `stdout`)

`native/compy-hid` accepts `--vid <hex|dec>` (default `0xFFFE`) and `--pid <hex|dec>` (default `0x0101`) and exchanges newline-delimited JSON.

**Events emitted on `stdout` (`NativeInboundEvent`):**
```json
{"type":"ready","pid":12345}
{"type":"device_status","connected":true,"seized":true,"product":"COMFY-5 USB Keyboard","vendorId":65534,"productId":257,"permissionError":null}
{"type":"permissions","accessibility":true,"inputMonitoring":"granted","seized":true,"message":null}
{"type":"frontmost_app","bundleId":"com.exafunction.windsurf","name":"Devin"}
{"type":"hid_report","bytes":[0,0,18,0,0,0,0,0],"rawHex":"00 00 12 00 00 00 00 00","timestamp":1796563359916}
{"type":"action_result","id":"cmd_1","ok":true}
{"type":"log","level":"warn","message":"..."}
```

**Commands accepted on `stdin` (`NativeOutboundCommand`):**
```json
{"type":"check_permissions"}
{"type":"request_permissions","pane":"inputMonitoring"}
{"type":"send_hotkey","id":"cmd_1","key":"enter","modifiers":["cmd"]}
{"type":"paste_text","id":"cmd_2","text":"fix it.","pressEnter":true,"restoreDelayMs":180}
{"type":"focus_app","id":"cmd_3","bundleId":"com.exafunction.windsurf"}
{"type":"set_leds","id":"cmd_4","mask":1}
```
*(Note: `focus_app` also resolves plain macOS app names like `"Slack"` or `"Arc"`, and `paste_text` snapshots and restores `NSPasteboard.general` items guarded by `changeCount` so your clipboard is not clobbered.)*

### 4. Layer Resolution & Action Schema (`data/config.json`)

When a button press arrives (and neither **Record Mode** nor **Paused** is active):
1. Check per-button `cooldownMs` throttle (prevents roller bursts from firing repeatedly).
2. Compute effective layer:
   - If `pinnedLayerId` is set → use `layers[pinnedLayerId]`.
   - Else → match the first layer whose `bundleId` equals `frontmostApp.bundleId`.
   - Else → `global`.
3. Look up `layers[effectiveLayerId].mappings[keyId]`, falling back to `layers.global.mappings[keyId]`.
4. Play optional `sound` fire-and-forget via `afplay`, then execute `action` (and on `release`, execute optional `onRelease` if configured).

**Supported Action Types (`src/types.ts`):**
- `hotkey`: `{ type: "hotkey", key: "enter", modifiers: ["cmd"] }`
- `prompt`: `{ type: "prompt", text: "...", pressEnter: true }`
- `focus_app`: `{ type: "focus_app", bundleId: "com.exafunction.windsurf", pinLayerId?: string | null }`
- `grokbot_agent`: `{ type: "grokbot_agent", agentId: "<id or x.ai/bot/agent link>", prompt?: "..." }`
- `switch_layer`: `{ type: "switch_layer", mode: "pin" | "auto" | "cycle", layerId?, cycleLayers? }`
- `shell`: `{ type: "shell", command: "...", cwd?: "..." }`
- `sequence`: `{ type: "sequence", steps: [{ action, delayMs? }, ...] }`

### 5. Local HTTP & WebSocket API (`127.0.0.1:4111`)

- `GET /ws` — Live WebSocket pushing `snapshot`, `state`, `config`, `hid_event`, and `activity` messages.
- `GET /api/state` — Full runtime state, config, and sound catalog.
- `POST /api/mode` — Set `{ paused?, recordMode?, pinnedLayerId? }`.
- `PUT /api/buttons/:keyId` / `DELETE /api/buttons/:keyId` — Manage recorded physical buttons.
- `POST /api/layers` / `PUT /api/layers/:layerId` / `DELETE /api/layers/:layerId` — Manage layers.
- `PUT /api/layers/:layerId/mappings/:keyId` / `DELETE /api/layers/:layerId/mappings/:keyId` — Manage button mappings.
- `GET /api/templates` / `POST /api/templates` / `POST /api/templates/:id/apply` / `DELETE /api/templates/:id` — Browse, save, merge/replace, and delete templates.
- `GET /api/apps` — List installed macOS apps (`?refresh=1` to rescan).
- `GET /api/sounds` / `POST /api/sounds/preview` — Discover & preview system + custom sounds.
- `POST /api/actions/test` — Trigger any action + sound immediately.
- `GET /api/permissions/info` / `POST /api/permissions/{check,request,open,reveal,reconnect}` — Permissions walkthrough controls.

---

## Development & Tests

```bash
bun run build:native   # Compile native/compy-hid.swift -> native/compy-hid
bun run typecheck      # TypeScript strict check
bun test               # Unit tests (HID parser, config store, engine, templates)
bun run dev            # Run daemon with live reload
```

## Audio Credits

All `sounds/animal-*.m4a` clips are converted from CC0 1.0 (Public Domain) real animal recordings curated in [`kzahel/tilefun`](https://github.com/kzahel/tilefun). See [`sounds/CREDITS.md`](sounds/CREDITS.md).
