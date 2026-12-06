import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { extname, join } from "node:path";
import { summarizeAction } from "./engine";
import type {
  ButtonDefinition,
  CompyConfig,
  CompyTemplate,
  Mapping,
  TemplateApplyOptions,
  TemplateButtonHint,
  TemplateSummary,
} from "./types";

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || `template-${Date.now()}`
  );
}

function summarizeTemplate(tpl: CompyTemplate): TemplateSummary {
  const layerIds = Object.keys(tpl.layers);
  let mappingCount = 0;
  const preview: TemplateSummary["preview"] = [];

  for (const [layerId, layer] of Object.entries(tpl.layers)) {
    for (const [keyId, mapping] of Object.entries(layer.mappings ?? {})) {
      mappingCount++;
      const btnHint = tpl.buttons?.[keyId];
      preview.push({
        layerId,
        keyId,
        buttonLabel: btnHint?.label ?? keyId,
        mappingLabel: mapping.label || summarizeAction(mapping.action),
        sound: mapping.sound?.value,
      });
    }
  }

  return {
    id: tpl.id,
    name: tpl.name,
    description: tpl.description,
    builtin: Boolean(tpl.builtin),
    tags: Array.isArray(tpl.tags) ? tpl.tags : [],
    createdAt: tpl.createdAt,
    buttonCount: tpl.buttons ? Object.keys(tpl.buttons).length : 0,
    mappingCount,
    layerIds,
    preview,
  };
}

function cloneMapping(mapping: Mapping, applySounds: boolean): Mapping {
  const copy = structuredClone(mapping);
  if (!applySounds) {
    copy.sound = null;
    if (copy.onRelease) {
      copy.onRelease.sound = null;
    }
  }
  return copy;
}

export function applyTemplateToConfig(
  current: CompyConfig,
  template: CompyTemplate,
  options: TemplateApplyOptions,
): { config: CompyConfig; addedMappings: number; keptMappings: number; updatedButtons: number } {
  const next = structuredClone(current);
  const mode = options.mode ?? "merge";
  const organizeButtons = options.organizeButtons ?? false;
  const applySounds = options.applySounds ?? true;

  let addedMappings = 0;
  let keptMappings = 0;
  let updatedButtons = 0;

  // 1. Ensure buttons exist (for any template key not yet recorded) and optionally organize groups/colors/types
  if (template.buttons) {
    for (const [keyId, hint] of Object.entries(template.buttons)) {
      const existing = next.buttons[keyId];
      if (!existing) {
        const created: ButtonDefinition = {
          keyId,
          label: hint.label ?? keyId,
          type: hint.type ?? "button",
          group: hint.group ?? "other",
          color: hint.color ?? "#3b82f6",
          cooldownMs: hint.cooldownMs ?? (hint.type === "roller" ? 200 : 0),
          rollerGroup: hint.rollerGroup,
          recordedAt: new Date().toISOString(),
        };
        next.buttons[keyId] = created;
        updatedButtons++;
      } else if (organizeButtons) {
        if (hint.group) existing.group = hint.group;
        if (hint.color) existing.color = hint.color;
        if (hint.type) existing.type = hint.type;
        if (typeof hint.cooldownMs === "number") existing.cooldownMs = hint.cooldownMs;
        if (hint.rollerGroup !== undefined) existing.rollerGroup = hint.rollerGroup;
        updatedButtons++;
      }
    }
  }

  // 2. Apply layer mappings according to mode ("merge" keeps existing mappings, "replace" overwrites)
  if (mode === "replace") {
    for (const layer of Object.values(next.layers)) {
      layer.mappings = {};
    }
  }

  for (const [layerId, tplLayer] of Object.entries(template.layers)) {
    if (!next.layers[layerId]) {
      next.layers[layerId] = {
        id: layerId,
        name: tplLayer.name ?? layerId,
        bundleId: layerId === "global" ? null : (tplLayer.bundleId ?? null),
        color: tplLayer.color ?? "#8b5cf6",
        mappings: {},
      };
      if (!next.layerOrder.includes(layerId)) {
        next.layerOrder.push(layerId);
      }
    }

    const targetLayer = next.layers[layerId]!;
    for (const [keyId, tplMapping] of Object.entries(tplLayer.mappings ?? {})) {
      if (mode === "merge" && targetLayer.mappings[keyId]) {
        keptMappings++;
        continue;
      }
      targetLayer.mappings[keyId] = cloneMapping(tplMapping, applySounds);
      addedMappings++;
    }
  }

  return { config: next, addedMappings, keptMappings, updatedButtons };
}

export class TemplateStore {
  constructor(private readonly dirPath: string) {
    mkdirSync(this.dirPath, { recursive: true });
  }

  private fileFor(id: string): string {
    const safeId = slugify(id);
    return join(this.dirPath, `${safeId}.json`);
  }

  listAll(): CompyTemplate[] {
    if (!existsSync(this.dirPath)) return [];
    const results: CompyTemplate[] = [];
    for (const file of readdirSync(this.dirPath)) {
      if (extname(file).toLowerCase() !== ".json") continue;
      try {
        const raw = readFileSync(join(this.dirPath, file), "utf8");
        const parsed = JSON.parse(raw) as CompyTemplate;
        if (parsed && parsed.id && parsed.name && parsed.layers) {
          results.push(parsed);
        }
      } catch {
        // Ignore malformed template files
      }
    }
    results.sort((a, b) => {
      if (a.builtin !== b.builtin) return a.builtin ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return results;
  }

  listSummaries(): TemplateSummary[] {
    return this.listAll().map(summarizeTemplate);
  }

  get(id: string): CompyTemplate | null {
    const direct = this.fileFor(id);
    if (existsSync(direct)) {
      try {
        return JSON.parse(readFileSync(direct, "utf8")) as CompyTemplate;
      } catch {
        return null;
      }
    }
    return this.listAll().find((t) => t.id === id) ?? null;
  }

  saveFromConfig(
    config: CompyConfig,
    input: { name: string; description?: string; tags?: string[]; includeButtons?: boolean },
  ): CompyTemplate {
    const baseId = slugify(input.name);
    let id = baseId;
    let suffix = 2;
    while (existsSync(this.fileFor(id))) {
      const existing = this.get(id);
      if (existing && !existing.builtin && existing.name.toLowerCase() === input.name.trim().toLowerCase()) {
        break;
      }
      id = `${baseId}-${suffix++}`;
    }

    const buttons: Record<string, TemplateButtonHint> | undefined =
      input.includeButtons === false
        ? undefined
        : Object.fromEntries(
            Object.entries(config.buttons).map(([keyId, b]) => [
              keyId,
              {
                label: b.label,
                type: b.type,
                group: b.group,
                color: b.color,
                cooldownMs: b.cooldownMs,
                ...(b.rollerGroup ? { rollerGroup: b.rollerGroup } : {}),
              },
            ]),
          );

    const layers: CompyTemplate["layers"] = {};
    for (const layerId of config.layerOrder) {
      const layer = config.layers[layerId];
      if (!layer) continue;
      if (Object.keys(layer.mappings).length === 0 && layerId !== "global") continue;
      layers[layerId] = {
        name: layer.name,
        bundleId: layer.bundleId,
        color: layer.color,
        mappings: structuredClone(layer.mappings),
      };
    }

    const template: CompyTemplate = {
      id,
      name: input.name.trim() || id,
      description: input.description?.trim() || "Saved from current Compy configuration",
      builtin: false,
      tags: Array.isArray(input.tags) && input.tags.length > 0 ? input.tags : ["custom"],
      createdAt: new Date().toISOString(),
      buttons,
      layers,
    };

    const target = this.fileFor(id);
    const tmp = `${target}.tmp.${process.pid}.${Date.now()}`;
    writeFileSync(tmp, JSON.stringify(template, null, 2) + "\n", "utf8");
    renameSync(tmp, target);
    return template;
  }

  delete(id: string): void {
    const existing = this.get(id);
    if (!existing) {
      throw new Error(`Template not found: ${id}`);
    }
    if (existing.builtin) {
      throw new Error(`Cannot delete built-in template: ${existing.name}`);
    }
    const target = this.fileFor(existing.id);
    if (existsSync(target)) {
      unlinkSync(target);
    }
  }
}
