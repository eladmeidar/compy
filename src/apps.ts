import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

export interface InstalledApp {
  name: string;
  bundleId: string;
  path: string;
  featured: boolean;
}

const FEATURED_NAMES = new Set([
  "Devin",
  "Grok Bot",
  "Cursor",
  "Arc",
  "Warp",
  "ChatGPT",
  "Slack",
  "Telegram",
  "Zen",
  "Google Chrome",
  "Safari",
  "Terminal",
  "Spotify",
  "Godot",
]);

let cachedApps: InstalledApp[] | null = null;

export function listInstalledApps(forceRefresh = false): InstalledApp[] {
  if (cachedApps && !forceRefresh) {
    return cachedApps;
  }

  const dirs = [
    "/Applications",
    join(homedir(), "Applications"),
    "/System/Applications",
    "/System/Applications/Utilities",
  ];

  const byBundleId = new Map<string, InstalledApp>();

  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.endsWith(".app")) continue;
      const appPath = join(dir, entry);
      const plistPath = join(appPath, "Contents", "Info.plist");
      if (!existsSync(plistPath)) continue;

      const res = Bun.spawnSync(["plutil", "-extract", "CFBundleIdentifier", "raw", "-o", "-", plistPath], {
        stdout: "pipe",
        stderr: "ignore",
      });
      if (res.exitCode !== 0) continue;
      const bundleId = res.stdout.toString().trim();
      if (!bundleId || byBundleId.has(bundleId)) continue;

      const name = basename(entry, ".app");
      byBundleId.set(bundleId, {
        name,
        bundleId,
        path: appPath,
        featured: FEATURED_NAMES.has(name),
      });
    }
  }

  const apps = [...byBundleId.values()].sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  cachedApps = apps;
  return apps;
}
