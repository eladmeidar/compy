export type ButtonType = "button" | "switch" | "roller";

export type ButtonGroup =
  | "colors"
  | "characters"
  | "piano"
  | "phone"
  | "roller"
  | "special"
  | "other";

export type ModifierKey = "cmd" | "ctrl" | "opt" | "shift";

export interface SoundConfig {
  source: "system" | "file";
  value: string;
  volume?: number;
}

export type HotkeyMode = "tap" | "hold" | "release";

export type Action =
  | {
      type: "hotkey";
      key: string;
      modifiers: ModifierKey[];
      mode?: HotkeyMode;
    }
  | {
      type: "prompt";
      text: string;
      pressEnter: boolean;
    }
  | {
      type: "focus_app";
      bundleId: string;
      pinLayerId?: string | null;
    }
  | {
      type: "grokbot_agent";
      agentId: string;
      prompt?: string;
    }
  | {
      type: "switch_layer";
      mode: "pin" | "auto" | "cycle";
      layerId?: string;
      cycleLayers?: string[];
    }
  | {
      type: "shell";
      command: string;
      cwd?: string;
    }
  | {
      type: "sequence";
      steps: Array<{
        action: Action;
        delayMs?: number;
      }>;
    };

export interface TriggerBinding {
  sound?: SoundConfig | null;
  action: Action;
}

export interface Mapping {
  label?: string;
  sound?: SoundConfig | null;
  action: Action;
  onRelease?: TriggerBinding | null;
}

export interface ButtonDefinition {
  keyId: string;
  label: string;
  type: ButtonType;
  group: ButtonGroup;
  color: string;
  cooldownMs: number;
  rollerGroup?: string;
  rawHex?: string;
  recordedAt: string;
}

export interface LayerDefinition {
  id: string;
  name: string;
  bundleId: string | null;
  color?: string;
  mappings: Record<string, Mapping>;
}

export interface DeviceConfig {
  vendorId: number;
  productId: number;
  name: string;
}

export interface CompyConfig {
  version: 1;
  device: DeviceConfig;
  buttons: Record<string, ButtonDefinition>;
  layers: Record<string, LayerDefinition>;
  layerOrder: string[];
}

export interface FrontmostApp {
  bundleId: string;
  name: string;
}

export interface DeviceStatus {
  connected: boolean;
  seized: boolean;
  product: string;
  vendorId: number;
  productId: number;
  permissionError?: string | null;
}

export interface PermissionStatus {
  accessibility: boolean;
  inputMonitoring: "granted" | "denied" | "unknown";
  seized: boolean;
  message?: string;
}

export interface PermissionEnvironment {
  hostAppName: string | null;
  hostAppPath: string | null;
  bunPath: string;
  nativeBinaryPath: string;
  recommendedTargetName: string;
  recommendedTargetPath: string;
  launchedViaApp: boolean;
}

export type NativeInboundEvent =
  | {
      type: "ready";
      pid: number;
    }
  | {
      type: "device_status";
      connected: boolean;
      seized: boolean;
      product: string;
      vendorId: number;
      productId: number;
      permissionError?: string | null;
    }
  | {
      type: "permissions";
      accessibility: boolean;
      inputMonitoring: "granted" | "denied" | "unknown";
      seized: boolean;
      message?: string;
    }
  | {
      type: "frontmost_app";
      bundleId: string;
      name: string;
    }
  | {
      type: "hid_report";
      bytes: number[];
      rawHex: string;
      timestamp: number;
    }
  | {
      type: "action_result";
      id: string;
      ok: boolean;
      error?: string;
    }
  | {
      type: "log";
      level: "info" | "warn" | "error";
      message: string;
    };

export type NativeOutboundCommand =
  | { type: "check_permissions" }
  | { type: "request_permissions"; pane: "inputMonitoring" | "accessibility" | "both" }
  | { type: "send_hotkey"; id: string; key: string; modifiers: ModifierKey[]; mode?: HotkeyMode }
  | {
      type: "paste_text";
      id: string;
      text: string;
      pressEnter: boolean;
      restoreDelayMs?: number;
    }
  | { type: "focus_app"; id: string; bundleId: string }
  | { type: "set_leds"; id: string; mask: number };

export interface ParsedHidEvent {
  kind: "press" | "release";
  keyId: string;
  modifiers: number;
  usages: number[];
  rawHex: string;
  timestamp: number;
}

export interface ActivityEntry {
  id: string;
  timestamp: string;
  kind: "press" | "release" | "action" | "error" | "system";
  keyId?: string;
  buttonLabel?: string;
  layerId?: string;
  actionSummary?: string;
  sound?: string;
  rawHex?: string;
  output?: string;
  error?: string;
}

export interface RuntimeState {
  device: DeviceStatus;
  permissions: PermissionStatus;
  frontmostApp: FrontmostApp | null;
  pinnedLayerId: string | null;
  effectiveLayerId: string;
  paused: boolean;
  recordMode: boolean;
  recentActivity: ActivityEntry[];
}

export interface SoundCatalog {
  system: string[];
  custom: Array<{ name: string; path: string }>;
}

export type WsServerMessage =
  | { type: "snapshot"; state: RuntimeState; config: CompyConfig; sounds: SoundCatalog }
  | { type: "state"; state: RuntimeState }
  | { type: "config"; config: CompyConfig }
  | { type: "hid_event"; event: ParsedHidEvent; button: ButtonDefinition | null; recordMode: boolean }
  | { type: "activity"; entry: ActivityEntry };

export type TemplateApplyMode = "merge" | "replace";

export interface TemplateButtonHint {
  label?: string;
  type?: ButtonType;
  group?: ButtonGroup;
  color?: string;
  cooldownMs?: number;
  rollerGroup?: string;
}

export interface CompyTemplate {
  id: string;
  name: string;
  description: string;
  builtin: boolean;
  tags: string[];
  createdAt: string;
  buttons?: Record<string, TemplateButtonHint>;
  layers: Record<
    string,
    {
      name?: string;
      bundleId?: string | null;
      color?: string;
      mappings: Record<string, Mapping>;
    }
  >;
}

export interface TemplateSummary {
  id: string;
  name: string;
  description: string;
  builtin: boolean;
  tags: string[];
  createdAt: string;
  buttonCount: number;
  mappingCount: number;
  layerIds: string[];
  preview: Array<{
    layerId: string;
    keyId: string;
    buttonLabel: string;
    mappingLabel: string;
    sound?: string;
  }>;
}

export interface TemplateApplyOptions {
  mode: TemplateApplyMode;
  organizeButtons?: boolean;
  applySounds?: boolean;
}
