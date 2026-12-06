import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { ConfigStore } from "./config";
import { CompyEngine } from "./engine";
import { ProcessHidBridge } from "./hid-bridge";
import { startServer } from "./server";
import { installLaunchAgent, uninstallLaunchAgent } from "./service";
import { MacOsSoundPlayer } from "./sound";
import { TemplateStore } from "./templates";

const PROJECT_ROOT = resolve(dirname(import.meta.dir));

function ensureNativeBinary(): string {
  const binaryPath = join(PROJECT_ROOT, "native", "compy-hid");
  if (existsSync(binaryPath)) {
    return binaryPath;
  }

  const swiftPath = join(PROJECT_ROOT, "native", "compy-hid.swift");
  if (!existsSync(swiftPath)) {
    throw new Error(`Missing native source file: ${swiftPath}`);
  }

  console.log("Compiling native/compy-hid...");
  const build = Bun.spawnSync(
    [
      "swiftc",
      "-O",
      "-framework",
      "IOKit",
      "-framework",
      "CoreGraphics",
      "-framework",
      "AppKit",
      "-framework",
      "ApplicationServices",
      swiftPath,
      "-o",
      binaryPath,
    ],
    { stdout: "inherit", stderr: "inherit" },
  );
  if (build.exitCode !== 0) {
    throw new Error(`Failed to compile native/compy-hid (exit ${build.exitCode})`);
  }
  return binaryPath;
}

function main() {
  const args = process.argv.slice(2);
  if (args[0] === "service") {
    if (args[1] === "install") {
      ensureNativeBinary();
      installLaunchAgent(PROJECT_ROOT);
      return;
    }
    if (args[1] === "uninstall") {
      uninstallLaunchAgent();
      return;
    }
    console.error("Usage: bun run src/index.ts service <install|uninstall>");
    process.exit(1);
  }

  const port = Number(process.env.COMPY_PORT || process.env.PORT || 4111);
  const host = process.env.COMPY_HOST || "127.0.0.1";
  const configPath = join(PROJECT_ROOT, "data", "config.json");
  const templatesDir = join(PROJECT_ROOT, "templates");
  const soundsDir = join(PROJECT_ROOT, "sounds");
  const webDir = join(PROJECT_ROOT, "web");

  const binaryPath = ensureNativeBinary();
  const configStore = new ConfigStore(configPath);
  const templateStore = new TemplateStore(templatesDir);
  const cfg = configStore.get();
  const soundPlayer = new MacOsSoundPlayer(soundsDir);
  const bridge = new ProcessHidBridge(binaryPath, cfg.device.vendorId, cfg.device.productId);
  const engine = new CompyEngine(configStore, bridge, soundPlayer);

  engine.start();
  const { stop: stopServer } = startServer({
    port,
    host,
    webDir,
    nativeBinaryPath: binaryPath,
    configStore,
    templateStore,
    engine,
    soundPlayer,
  });

  console.log(`Compy daemon running at http://${host}:${port}`);
  console.log(
    `Target USB HID device: ${cfg.device.name} (VID 0x${cfg.device.vendorId.toString(16)}, PID 0x${cfg.device.productId.toString(16)})`,
  );

  const shutdown = () => {
    console.log("\nShutting down Compy...");
    stopServer();
    engine.stop();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main();
