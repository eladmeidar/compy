import { existsSync } from "node:fs";
import { join } from "node:path";
import type { ServerWebSocket } from "bun";
import type { ConfigStore } from "./config";
import type { CompyEngine } from "./engine";
import type { SoundPlayer } from "./sound";
import type {
  Action,
  ButtonDefinition,
  Mapping,
  SoundConfig,
  WsServerMessage,
} from "./types";

interface ServerOptions {
  port: number;
  host?: string;
  webDir: string;
  configStore: ConfigStore;
  engine: CompyEngine;
  soundPlayer: SoundPlayer;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

async function readJson<T>(req: Request): Promise<T> {
  return (await req.json()) as T;
}

export function startServer(options: ServerOptions) {
  const { port, host = "127.0.0.1", webDir, configStore, engine, soundPlayer } = options;
  const sockets = new Set<ServerWebSocket<unknown>>();

  const unsubscribe = engine.subscribe((msg: WsServerMessage) => {
    const payload = JSON.stringify(msg);
    for (const ws of sockets) {
      try {
        ws.send(payload);
      } catch {
        sockets.delete(ws);
      }
    }
  });

  const server = Bun.serve({
    hostname: host,
    port,
    async fetch(req, srv) {
      const url = new URL(req.url);
      const { pathname } = url;

      if (pathname === "/ws") {
        if (srv.upgrade(req)) {
          return undefined;
        }
        return new Response("WebSocket upgrade failed", { status: 400 });
      }

      if (pathname.startsWith("/api/")) {
        try {
          return await handleApi(req, pathname, configStore, engine, soundPlayer);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return jsonResponse({ error: message }, 400);
        }
      }

      return serveStatic(webDir, pathname);
    },
    websocket: {
      open(ws) {
        sockets.add(ws);
        const snapshot: WsServerMessage = {
          type: "snapshot",
          state: engine.getState(),
          config: configStore.get(),
          sounds: soundPlayer.catalog(),
        };
        ws.send(JSON.stringify(snapshot));
      },
      message() {
        // Client communicates mutations via REST API
      },
      close(ws) {
        sockets.delete(ws);
      },
    },
  });

  return {
    server,
    stop() {
      unsubscribe();
      server.stop(true);
    },
  };
}

function serveStatic(webDir: string, pathname: string): Response {
  const fileMap: Record<string, { file: string; type: string }> = {
    "/": { file: "index.html", type: "text/html; charset=utf-8" },
    "/index.html": { file: "index.html", type: "text/html; charset=utf-8" },
    "/styles.css": { file: "styles.css", type: "text/css; charset=utf-8" },
    "/app.js": { file: "app.js", type: "application/javascript; charset=utf-8" },
  };
  const target = fileMap[pathname];
  if (!target) {
    return new Response("Not Found", { status: 404 });
  }
  const fullPath = join(webDir, target.file);
  if (!existsSync(fullPath)) {
    return new Response("UI file not found", { status: 404 });
  }
  return new Response(Bun.file(fullPath), {
    headers: {
      "Content-Type": target.type,
      "Cache-Control": "no-cache",
    },
  });
}

async function handleApi(
  req: Request,
  pathname: string,
  configStore: ConfigStore,
  engine: CompyEngine,
  soundPlayer: SoundPlayer,
): Promise<Response> {
  const method = req.method.toUpperCase();

  if (method === "GET" && pathname === "/api/state") {
    return jsonResponse({
      state: engine.getState(),
      config: configStore.get(),
      sounds: soundPlayer.catalog(),
    });
  }

  if (method === "GET" && pathname === "/api/sounds") {
    return jsonResponse(soundPlayer.catalog());
  }

  if (method === "POST" && pathname === "/api/mode") {
    const body = await readJson<{
      paused?: boolean;
      recordMode?: boolean;
      pinnedLayerId?: string | null;
    }>(req);
    const state = engine.setMode(body);
    return jsonResponse({ state });
  }

  if (method === "POST" && pathname === "/api/permissions/check") {
    engine.checkPermissions();
    return jsonResponse({ ok: true });
  }

  if (method === "POST" && pathname === "/api/permissions/open") {
    const body = await readJson<{ pane?: "inputMonitoring" | "accessibility" }>(req);
    const url =
      body.pane === "accessibility"
        ? "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"
        : "x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent";
    Bun.spawn(["open", url], { stdout: "ignore", stderr: "ignore" });
    return jsonResponse({ ok: true });
  }

  if (method === "POST" && pathname === "/api/activity/clear") {
    engine.clearActivity();
    return jsonResponse({ ok: true });
  }

  if (method === "POST" && pathname === "/api/actions/test") {
    const body = await readJson<{ action: Action; sound?: SoundConfig | null }>(req);
    const result = await engine.testAction(body.action, body.sound);
    return jsonResponse(result);
  }

  if (method === "POST" && pathname === "/api/sounds/preview") {
    const body = await readJson<SoundConfig>(req);
    const result = soundPlayer.play(body);
    return jsonResponse(result, result.ok ? 200 : 400);
  }

  // /api/buttons/:keyId
  const buttonMatch = pathname.match(/^\/api\/buttons\/([^/]+)$/);
  if (buttonMatch) {
    const keyId = decodeURIComponent(buttonMatch[1]!);
    if (method === "PUT") {
      const body = await readJson<Omit<ButtonDefinition, "keyId" | "recordedAt">>(req);
      const button = configStore.upsertButton({ ...body, keyId });
      engine.broadcastConfig();
      return jsonResponse({ config: configStore.get(), button });
    }
    if (method === "DELETE") {
      configStore.deleteButton(keyId);
      engine.broadcastConfig();
      return jsonResponse({ config: configStore.get() });
    }
  }

  // /api/layers
  if (pathname === "/api/layers" && method === "POST") {
    const body = await readJson<{ id?: string; name: string; bundleId: string | null; color?: string }>(
      req,
    );
    const layer = configStore.createLayer(body);
    engine.broadcastConfig();
    return jsonResponse({ config: configStore.get(), layer }, 201);
  }

  // /api/layers/:layerId/mappings/:keyId
  const mappingMatch = pathname.match(/^\/api\/layers\/([^/]+)\/mappings\/([^/]+)$/);
  if (mappingMatch) {
    const layerId = decodeURIComponent(mappingMatch[1]!);
    const keyId = decodeURIComponent(mappingMatch[2]!);
    if (method === "PUT") {
      const mapping = await readJson<Mapping>(req);
      configStore.setMapping(layerId, keyId, mapping);
      engine.broadcastConfig();
      return jsonResponse({ config: configStore.get() });
    }
    if (method === "DELETE") {
      configStore.deleteMapping(layerId, keyId);
      engine.broadcastConfig();
      return jsonResponse({ config: configStore.get() });
    }
  }

  // /api/layers/:layerId
  const layerMatch = pathname.match(/^\/api\/layers\/([^/]+)$/);
  if (layerMatch) {
    const layerId = decodeURIComponent(layerMatch[1]!);
    if (method === "PUT") {
      const body = await readJson<{ name?: string; bundleId?: string | null; color?: string }>(req);
      const layer = configStore.updateLayer(layerId, body);
      engine.broadcastConfig();
      return jsonResponse({ config: configStore.get(), layer });
    }
    if (method === "DELETE") {
      configStore.deleteLayer(layerId);
      engine.broadcastConfig();
      return jsonResponse({ config: configStore.get() });
    }
  }

  return jsonResponse({ error: `Unknown endpoint: ${method} ${pathname}` }, 404);
}
