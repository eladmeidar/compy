import { existsSync, readdirSync } from "node:fs";
import { basename, extname, isAbsolute, join, resolve } from "node:path";
import type { SoundCatalog, SoundConfig } from "./types";

const SYSTEM_SOUNDS_DIR = "/System/Library/Sounds";
const SUPPORTED_EXTS = new Set([".aiff", ".wav", ".mp3", ".m4a", ".caf", ".ogg"]);

export function listSounds(customDir: string): SoundCatalog {
  const system: string[] = [];
  if (existsSync(SYSTEM_SOUNDS_DIR)) {
    for (const file of readdirSync(SYSTEM_SOUNDS_DIR)) {
      if (extname(file).toLowerCase() === ".aiff") {
        system.push(basename(file, extname(file)));
      }
    }
    system.sort((a, b) => a.localeCompare(b));
  }

  const custom: Array<{ name: string; path: string }> = [];
  if (existsSync(customDir)) {
    for (const file of readdirSync(customDir)) {
      const ext = extname(file).toLowerCase();
      if (SUPPORTED_EXTS.has(ext)) {
        custom.push({
          name: basename(file, ext),
          path: join(customDir, file),
        });
      }
    }
    custom.sort((a, b) => a.name.localeCompare(b.name));
  }

  return { system, custom };
}

export function resolveSoundPath(sound: SoundConfig, customDir: string): string | null {
  if (!sound.value || !sound.value.trim()) {
    return null;
  }

  if (sound.source === "system") {
    const safeName = basename(sound.value.trim(), ".aiff");
    if (!/^[a-zA-Z0-9 _-]+$/.test(safeName)) {
      return null;
    }
    const candidate = join(SYSTEM_SOUNDS_DIR, `${safeName}.aiff`);
    return existsSync(candidate) ? candidate : null;
  }

  const candidate = isAbsolute(sound.value)
    ? sound.value
    : resolve(customDir, sound.value);
  return existsSync(candidate) ? candidate : null;
}

export interface SoundPlayer {
  play(sound: SoundConfig): { ok: boolean; error?: string };
  catalog(): SoundCatalog;
}

export class MacOsSoundPlayer implements SoundPlayer {
  constructor(private readonly customDir: string) {}

  catalog(): SoundCatalog {
    return listSounds(this.customDir);
  }

  play(sound: SoundConfig): { ok: boolean; error?: string } {
    const filePath = resolveSoundPath(sound, this.customDir);
    if (!filePath) {
      return { ok: false, error: `Sound not found: ${sound.value}` };
    }
    const rawVol = typeof sound.volume === "number" && Number.isFinite(sound.volume) ? sound.volume : 0.8;
    const volume = Math.max(0.05, Math.min(2.0, rawVol));
    try {
      Bun.spawn(["afplay", "-v", String(volume), filePath], {
        stdout: "ignore",
        stderr: "ignore",
      });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
