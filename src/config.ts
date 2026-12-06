import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type {
  ButtonDefinition,
  CompyConfig,
  LayerDefinition,
  Mapping,
} from "./types";

export const DEFAULT_DEVICE = {
  vendorId: 0xfffe,
  productId: 0x0101,
  name: "COMFY-5 USB Keyboard",
};

export function createDefaultConfig(): CompyConfig {
  return {
    version: 1,
    device: { ...DEFAULT_DEVICE },
    buttons: {},
    layers: {
      global: {
        id: "global",
        name: "Global",
        bundleId: null,
        color: "#64748b",
        mappings: {},
      },
      devin: {
        id: "devin",
        name: "Devin",
        bundleId: "com.exafunction.windsurf",
        color: "#6366f1",
        mappings: {},
      },
      grokbot: {
        id: "grokbot",
        name: "Grok Bot",
        bundleId: "com.anysphere.sand",
        color: "#f59e0b",
        mappings: {},
      },
      cursor: {
        id: "cursor",
        name: "Cursor",
        bundleId: "com.todesktop.230313mzl4w4u92",
        color: "#10b981",
        mappings: {},
      },
    },
    layerOrder: ["global", "devin", "grokbot", "cursor"],
  };
}

function normalizeConfig(raw: Partial<CompyConfig>): CompyConfig {
  const defaults = createDefaultConfig();
  const layers: Record<string, LayerDefinition> = {
    global: defaults.layers.global,
    ...(raw.layers ?? {}),
  };

  if (!layers.global) {
    layers.global = defaults.layers.global;
  }
  layers.global.id = "global";
  layers.global.bundleId = null;

  for (const [id, layer] of Object.entries(layers)) {
    layer.id = id;
    layer.mappings = layer.mappings ?? {};
  }

  const rawOrder = Array.isArray(raw.layerOrder) ? raw.layerOrder : Object.keys(layers);
  const seen = new Set<string>();
  const layerOrder: string[] = [];
  for (const id of ["global", ...rawOrder, ...Object.keys(layers)]) {
    if (layers[id] && !seen.has(id)) {
      seen.add(id);
      layerOrder.push(id);
    }
  }

  return {
    version: 1,
    device: {
      vendorId: raw.device?.vendorId ?? defaults.device.vendorId,
      productId: raw.device?.productId ?? defaults.device.productId,
      name: raw.device?.name ?? defaults.device.name,
    },
    buttons: raw.buttons ?? {},
    layers,
    layerOrder,
  };
}

export class ConfigStore {
  private config: CompyConfig;

  constructor(private readonly filePath: string) {
    this.config = this.load();
  }

  private load(): CompyConfig {
    if (!existsSync(this.filePath)) {
      const fresh = createDefaultConfig();
      this.writeAtomic(fresh);
      return fresh;
    }
    try {
      const text = readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(text) as Partial<CompyConfig>;
      return normalizeConfig(parsed);
    } catch {
      const fresh = createDefaultConfig();
      this.writeAtomic(fresh);
      return fresh;
    }
  }

  private writeAtomic(data: CompyConfig): void {
    const dir = dirname(this.filePath);
    mkdirSync(dir, { recursive: true });
    const tmpPath = `${this.filePath}.tmp.${process.pid}.${Date.now()}`;
    writeFileSync(tmpPath, JSON.stringify(data, null, 2) + "\n", "utf8");
    renameSync(tmpPath, this.filePath);
  }

  get(): CompyConfig {
    return structuredClone(this.config);
  }

  replaceAll(next: CompyConfig): CompyConfig {
    this.config = normalizeConfig(structuredClone(next));
    this.save();
    return this.get();
  }

  save(): void {
    this.writeAtomic(this.config);
  }

  upsertButton(button: Omit<ButtonDefinition, "recordedAt"> & { recordedAt?: string }): ButtonDefinition {
    const existing = this.config.buttons[button.keyId];
    const next: ButtonDefinition = {
      keyId: button.keyId,
      label: button.label.trim() || button.keyId,
      type: button.type ?? "button",
      group: button.group ?? "other",
      color: button.color || "#3b82f6",
      cooldownMs:
        typeof button.cooldownMs === "number" && Number.isFinite(button.cooldownMs) && button.cooldownMs >= 0
          ? Math.round(button.cooldownMs)
          : button.type === "roller"
            ? 200
            : 0,
      rollerGroup: button.rollerGroup?.trim() || undefined,
      rawHex: button.rawHex ?? existing?.rawHex,
      recordedAt: existing?.recordedAt ?? button.recordedAt ?? new Date().toISOString(),
    };
    this.config.buttons[button.keyId] = next;
    this.save();
    return structuredClone(next);
  }

  deleteButton(keyId: string): void {
    delete this.config.buttons[keyId];
    for (const layer of Object.values(this.config.layers)) {
      delete layer.mappings[keyId];
    }
    this.save();
  }

  createLayer(input: { id?: string; name: string; bundleId: string | null; color?: string }): LayerDefinition {
    const baseId =
      (input.id || input.name)
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "") || `layer-${Date.now()}`;
    let id = baseId;
    let suffix = 2;
    while (this.config.layers[id]) {
      id = `${baseId}-${suffix++}`;
    }

    const layer: LayerDefinition = {
      id,
      name: input.name.trim() || id,
      bundleId: input.bundleId?.trim() ? input.bundleId.trim() : null,
      color: input.color || "#8b5cf6",
      mappings: {},
    };
    this.config.layers[id] = layer;
    this.config.layerOrder.push(id);
    this.save();
    return structuredClone(layer);
  }

  updateLayer(
    layerId: string,
    patch: { name?: string; bundleId?: string | null; color?: string },
  ): LayerDefinition {
    const layer = this.config.layers[layerId];
    if (!layer) {
      throw new Error(`Layer not found: ${layerId}`);
    }
    if (patch.name !== undefined && patch.name.trim()) {
      layer.name = patch.name.trim();
    }
    if (patch.bundleId !== undefined && layerId !== "global") {
      layer.bundleId = patch.bundleId?.trim() ? patch.bundleId.trim() : null;
    }
    if (patch.color !== undefined) {
      layer.color = patch.color;
    }
    this.save();
    return structuredClone(layer);
  }

  deleteLayer(layerId: string): void {
    if (layerId === "global") {
      throw new Error("Cannot delete the global layer");
    }
    if (!this.config.layers[layerId]) {
      throw new Error(`Layer not found: ${layerId}`);
    }
    delete this.config.layers[layerId];
    this.config.layerOrder = this.config.layerOrder.filter((id) => id !== layerId);
    this.save();
  }

  setMapping(layerId: string, keyId: string, mapping: Mapping): void {
    const layer = this.config.layers[layerId];
    if (!layer) {
      throw new Error(`Layer not found: ${layerId}`);
    }
    layer.mappings[keyId] = structuredClone(mapping);
    this.save();
  }

  deleteMapping(layerId: string, keyId: string): void {
    const layer = this.config.layers[layerId];
    if (!layer) {
      throw new Error(`Layer not found: ${layerId}`);
    }
    delete layer.mappings[keyId];
    this.save();
  }
}
