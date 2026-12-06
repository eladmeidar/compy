import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const LABEL = "com.compy.daemon";

function plistPath(): string {
  return join(homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function buildPlist(projectRoot: string, bunPath: string): string {
  const logDir = join(projectRoot, "data");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${escapeXml(bunPath)}</string>
    <string>run</string>
    <string>${escapeXml(join(projectRoot, "src", "index.ts"))}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${escapeXml(projectRoot)}</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${escapeXml(join(logDir, "compy.out.log"))}</string>
  <key>StandardErrorPath</key>
  <string>${escapeXml(join(logDir, "compy.err.log"))}</string>
</dict>
</plist>
`;
}

export function installLaunchAgent(projectRoot: string): void {
  const bunPath = process.execPath;
  const target = plistPath();
  mkdirSync(join(homedir(), "Library", "LaunchAgents"), { recursive: true });
  mkdirSync(join(projectRoot, "data"), { recursive: true });
  writeFileSync(target, buildPlist(projectRoot, bunPath), "utf8");

  Bun.spawnSync(["launchctl", "unload", target], { stdout: "ignore", stderr: "ignore" });
  const res = Bun.spawnSync(["launchctl", "load", "-w", target], {
    stdout: "inherit",
    stderr: "inherit",
  });
  if (res.exitCode !== 0) {
    throw new Error(`launchctl load failed with exit code ${res.exitCode}`);
  }
  console.log(`Installed LaunchAgent at ${target}`);
  console.log(`Make sure ${bunPath} has Input Monitoring & Accessibility permissions in System Settings.`);
}

export function uninstallLaunchAgent(): void {
  const target = plistPath();
  if (existsSync(target)) {
    Bun.spawnSync(["launchctl", "unload", target], { stdout: "ignore", stderr: "ignore" });
    unlinkSync(target);
    console.log(`Removed LaunchAgent ${target}`);
  } else {
    console.log(`LaunchAgent not installed (${target})`);
  }
}
