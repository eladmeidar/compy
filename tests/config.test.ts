import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConfigStore } from "../src/config";

const tempDirs: string[] = [];

function makeTempConfigPath(): string {
  const dir = mkdtempSync(join(tmpdir(), "compy-config-test-"));
  tempDirs.push(dir);
  return join(dir, "config.json");
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("ConfigStore", () => {
  test("seeds default Comfy-5 device and AI harness layers", () => {
    const file = makeTempConfigPath();
    const store = new ConfigStore(file);
    const cfg = store.get();

    expect(cfg.device.vendorId).toBe(0xfffe);
    expect(cfg.device.productId).toBe(0x0101);
    expect(cfg.layerOrder).toEqual(["global", "devin", "grokbot", "cursor"]);
    expect(cfg.layers.devin?.bundleId).toBe("com.exafunction.windsurf");
    expect(cfg.layers.grokbot?.bundleId).toBe("com.anysphere.sand");
    expect(cfg.layers.cursor?.bundleId).toBe("com.todesktop.230313mzl4w4u92");
  });

  test("persists buttons, mappings, and cascades button deletion", () => {
    const file = makeTempConfigPath();
    const store = new ConfigStore(file);

    const btn = store.upsertButton({
      keyId: "u0x1e",
      label: "Red Phone",
      type: "switch",
      group: "phone",
      color: "#ef4444",
      cooldownMs: 0,
    });
    expect(btn.label).toBe("Red Phone");

    store.setMapping("devin", "u0x1e", {
      label: "Submit",
      sound: { source: "system", value: "Pop", volume: 0.8 },
      action: { type: "hotkey", key: "enter", modifiers: ["cmd"] },
    });

    // Reload from disk to verify atomic persistence
    const reloaded = new ConfigStore(file);
    expect(reloaded.get().buttons["u0x1e"]?.type).toBe("switch");
    expect(reloaded.get().layers.devin?.mappings["u0x1e"]?.label).toBe("Submit");

    reloaded.deleteButton("u0x1e");
    expect(reloaded.get().buttons["u0x1e"]).toBeUndefined();
    expect(reloaded.get().layers.devin?.mappings["u0x1e"]).toBeUndefined();
  });

  test("creates, updates, and deletes custom layers while protecting global", () => {
    const file = makeTempConfigPath();
    const store = new ConfigStore(file);

    const layer = store.createLayer({
      name: "Warp Terminal",
      bundleId: "dev.warp.Warp-Stable",
      color: "#22d3ee",
    });
    expect(layer.id).toBe("warp-terminal");
    expect(store.get().layerOrder).toContain("warp-terminal");

    store.updateLayer(layer.id, { name: "Warp" });
    expect(store.get().layers[layer.id]?.name).toBe("Warp");

    expect(() => store.deleteLayer("global")).toThrow();

    store.deleteLayer(layer.id);
    expect(store.get().layers[layer.id]).toBeUndefined();
    expect(store.get().layerOrder).not.toContain(layer.id);
  });
});
