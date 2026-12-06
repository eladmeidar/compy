import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDefaultConfig } from "../src/config";
import { applyTemplateToConfig, TemplateStore } from "../src/templates";
import type { CompyTemplate } from "../src/types";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "compy-tpl-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

const sampleTemplate: CompyTemplate = {
  id: "workflow",
  name: "Workflow",
  description: "Test workflow",
  builtin: true,
  tags: ["dev"],
  createdAt: "2026-12-06T00:00:00.000Z",
  buttons: {
    "u0x0c": { label: "hand", type: "button", group: "special", color: "#f97316", cooldownMs: 0 },
    "u0x0e": { label: "red", type: "button", group: "colors", color: "#ef4444", cooldownMs: 0 },
    "u0x1d": { label: "roller", type: "roller", group: "roller", color: "#06b6d4", cooldownMs: 250 },
  },
  layers: {
    global: {
      mappings: {
        "u0x0c": {
          label: "Template Hand",
          sound: { source: "system", value: "Ping" },
          action: { type: "prompt", text: "from template", pressEnter: true },
        },
        "u0x0e": {
          label: "Open PR",
          sound: { source: "system", value: "Hero" },
          action: { type: "prompt", text: "open a PR", pressEnter: true },
        },
      },
    },
  },
};

describe("templates", () => {
  test("merge mode keeps existing user mappings and only fills unmapped keys", () => {
    const cfg = createDefaultConfig();
    cfg.buttons["u0x0c"] = {
      keyId: "u0x0c",
      label: "hand",
      type: "button",
      group: "colors",
      color: "#ef4444",
      cooldownMs: 0,
      recordedAt: "2026-12-06T00:00:00.000Z",
    };
    cfg.layers.global!.mappings["u0x0c"] = {
      label: "My Tickets",
      action: { type: "prompt", text: "what are my open tickets?", pressEnter: true },
    };

    const res = applyTemplateToConfig(cfg, sampleTemplate, {
      mode: "merge",
      organizeButtons: true,
      applySounds: true,
    });

    expect(res.keptMappings).toBe(1);
    expect(res.addedMappings).toBe(1);
    // User's existing mapping for hand is preserved!
    expect(res.config.layers.global!.mappings["u0x0c"]?.action).toEqual({
      type: "prompt",
      text: "what are my open tickets?",
      pressEnter: true,
    });
    // Unmapped red key was filled from template!
    expect(res.config.layers.global!.mappings["u0x0e"]?.label).toBe("Open PR");
    expect(res.config.layers.global!.mappings["u0x0e"]?.sound?.value).toBe("Hero");
    // Button organization applied cleanly while keeping label
    expect(res.config.buttons["u0x0c"]?.group).toBe("special");
    expect(res.config.buttons["u0x1d"]?.type).toBe("roller");
    expect(res.config.buttons["u0x1d"]?.cooldownMs).toBe(250);
  });

  test("replace mode overwrites mappings and can strip sounds if applySounds is false", () => {
    const cfg = createDefaultConfig();
    cfg.layers.global!.mappings["u0x0c"] = {
      label: "Old",
      action: { type: "hotkey", key: "esc", modifiers: [] },
    };

    const res = applyTemplateToConfig(cfg, sampleTemplate, {
      mode: "replace",
      applySounds: false,
    });

    expect(res.config.layers.global!.mappings["u0x0c"]?.label).toBe("Template Hand");
    expect(res.config.layers.global!.mappings["u0x0c"]?.sound).toBeNull();
  });

  test("TemplateStore saves, lists, reloads, and deletes custom templates", () => {
    const dir = makeTempDir();
    const store = new TemplateStore(dir);
    const cfg = createDefaultConfig();
    cfg.layers.global!.mappings["u0x12"] = {
      label: "Approve",
      action: { type: "hotkey", key: "enter", modifiers: ["cmd"] },
    };

    const saved = store.saveFromConfig(cfg, {
      name: "My Daily Setup",
      description: "Saved snapshot",
    });
    expect(saved.id).toBe("my-daily-setup");
    expect(saved.builtin).toBe(false);

    const summaries = store.listSummaries();
    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.mappingCount).toBe(1);

    store.delete(saved.id);
    expect(store.listSummaries()).toHaveLength(0);
  });
});
