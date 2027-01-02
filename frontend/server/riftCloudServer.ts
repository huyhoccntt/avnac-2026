import http from 'http';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket as RawWebSocket } from 'ws';
import { RIFT_TICK_MS, RiftArenaEngine } from './riftArenaEngine.ts';
import {
  signRiftResultReceipt,
  verifyRiftCloudTicket,
  type RiftCloudTicketPayload,
  type RiftSessionResultPayload,
} from './riftCloudAuth.ts';
import { encodeRiftDeltaBinary } from '../src/utils/riftBinaryCodec.ts';
import {
  RIFT_BIN_OP_EJECT,
  RIFT_BIN_OP_INPUT,
  RIFT_BIN_OP_LEAVE,
  RIFT_BIN_OP_PING,
  RIFT_BIN_OP_RESPAWN,
  RIFT_BIN_OP_SPLIT,
} from '../src/types/rift.ts';

interface CloudPlayerClient {
  ws: RawWebSocket;
  ticket: RiftCloudTicketPayload;
  sentNetIds: Set<number>;
  finalized: boolean;
}

interface CloudRoomRuntime {
  roomId: string;
  arena: RiftArenaEngine;
  clients: Map<string, CloudPlayerClient>; // keyed by ticket.uid
  tickTimer: ReturnType<typeof setTimeout> | null;
}

export interface RiftCloudServerOptions {
  port?: number;
  host?: string;
  secret?: string;
  mainServerUrl?: string;
  allowedOrigins?: string[];
}

export interface RunningRiftCloudServer {
  httpServer: http.Server;
  port: number;
  close: () => Promise<void>;
}

function parseAllowedOrigins(raw?: string): Set<string> {
  const set = new Set<string>();
  if (!raw) return set;
  for (const part of raw.split(',')) {
    const clean = part.trim().replace(/\/+$/, '');
    if (clean) set.add(clean);
  }
  return set;
}

async function reportResultToMainServer(
  mainServerUrl: string,
  receipt: string
): Promise<void> {
  if (!mainServerUrl) return;
  const endpoint = `${mainServerUrl.replace(/\/+$/, '')}/api/internal/rift-result`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  timer.unref?.();
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Anva-Rift-Cloud': '1',
      },
      body: JSON.stringify({ receipt }),
      signal: controller.signal,
    });
    if (!res.ok) {
      console.warn(`[rift-cloud] webhook returned HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn('[rift-cloud] webhook delivery skipped/failed:', err instanceof Error ? err.message : err);
  } finally {
    clearTimeout(timer);
  }
}

export async function startRiftCloudServer(
  options?: RiftCloudServerOptions
): Promise<RunningRiftCloudServer> {
  const port = options?.port ?? Number(process.env.PORT || 8080);
  const host = options?.host ?? process.env.HOST ?? '0.0.0.0';
  const secret = (options?.secret ?? process.env.RIFT_CLOUD_SECRET ?? '').trim();
  const mainServerUrl = (options?.mainServerUrl ?? process.env.MAIN_SERVER_URL ?? '').trim();
  const allowedOriginSet = options?.allowedOrigins
    ? new Set(options.allowedOrigins.map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean))
    : parseAllowedOrigins(process.env.ALLOWED_ORIGINS);

  if (secret.length < 16) {
    throw new Error('RIFT_CLOUD_SECRET must be set and at least 16 characters long.');
  }

  const rooms = new Map<string, CloudRoomRuntime>();
  const usedSessionIds = new Map<string, number>(); // sid -> expiresAt

  const pruneUsedSessions = () => {
    const now = Date.now();
    for (const [sid, exp] of usedSessionIds.entries()) {
      if (exp < now) usedSessionIds.delete(sid);
    }
  };

  const stopRoomLoopIfEmpty = (runtime: CloudRoomRuntime) => {
    if (runtime.clients.size > 0 && runtime.arena.getHumanCount() > 0) return;
    if (runtime.tickTimer) {
      clearTimeout(runtime.tickTimer);
      runtime.tickTimer = null;
    }
    if (runtime.clients.size === 0) {
      rooms.delete(runtime.roomId);
    }
  };

  const ensureRoomRunning = (roomId: string): CloudRoomRuntime => {
    let runtime = rooms.get(roomId);
    if (!runtime) {
      runtime = {
        roomId,
        arena: new RiftArenaEngine(),
        clients: new Map(),
        tickTimer: null,
      };
      rooms.set(roomId, runtime);
    }

    if (!runtime.tickTimer) {
      let nextTickAt = performance.now() + RIFT_TICK_MS;
      const runTick = () => {
        runtime!.tickTimer = null;
        if (runtime!.clients.size === 0 || runtime!.arena.getHumanCount() === 0) {
          stopRoomLoopIfEmpty(runtime!);
          return;
        }

        runtime!.arena.step();
        for (const client of runtime!.clients.values()) {
          if (client.ws.readyState !== RawWebSocket.OPEN) continue;
          if (client.ws.bufferedAmount > 4096) continue;
          const { delta } = runtime!.arena.getDeltaForPlayer(client.ticket.uid);
          const bin = encodeRiftDeltaBinary(delta, {
            getNetId: (pid) => runtime!.arena.getPlayerNetId(pid),
            sentNetIds: client.sentNetIds,
          });
          client.ws.send(bin, { binary: true });
        }
        runtime!.arena.clearPendingEvents();

        const now = performance.now();
        nextTickAt += RIFT_TICK_MS;
        if (nextTickAt < now - RIFT_TICK_MS * 2) {
          nextTickAt = now + RIFT_TICK_MS;
        }
        const delayMs = Math.max(1, Math.round(nextTickAt - now));
        const timer = setTimeout(runTick, delayMs);
        timer.unref?.();
        runtime!.tickTimer = timer;
      };

      const first = setTimeout(runTick, RIFT_TICK_MS);
      first.unref?.();
      runtime.tickTimer = first;
    }

    return runtime;
  };

  const finalizeClientSession = (
    runtime: CloudRoomRuntime,
    client: CloudPlayerClient,
    sendToClientBeforeClose: boolean
  ): void => {
    if (client.finalized) return;
    client.finalized = true;

    const stats = runtime.arena.getPlayerSessionStats(client.ticket.uid);
    const resultPayload: RiftSessionResultPayload = {
      sid: client.ticket.sid,
      uid: client.ticket.uid,
      roomId: runtime.roomId,
      playerName: stats?.playerName ?? client.ticket.name,
      peakMass: stats?.peakMass ?? 0,
      finalMass: stats?.finalMass ?? 0,
      gameXp: stats?.gameXp ?? 0,
      gameTier: stats?.gameTier ?? 1,
      kills: stats?.kills ?? 0,
      deaths: stats?.deaths ?? 0,
      durationSec: stats?.durationSec ?? Math.max(0, Math.round((Date.now() - client.ticket.iat) / 1000)),
      endedAt: Date.now(),
    };

    if (runtime.clients.get(client.ticket.uid) === client) {
      runtime.clients.delete(client.ticket.uid);
      runtime.arena.leavePlayer(client.ticket.uid);
      stopRoomLoopIfEmpty(runtime);
    }

    const receipt = signRiftResultReceipt(resultPayload, secret);

    if (sendToClientBeforeClose && client.ws.readyState === RawWebSocket.OPEN) {
      try {
        client.ws.send(JSON.stringify({ type: 'result', receipt, summary: resultPayload }));
      } catch {
        // ignore close race
      }
      setTimeout(() => {
        try {
          client.ws.close(1000, 'rift-session-complete');
        } catch {
          // ignore
        }
      }, 60).unref?.();
    }

    // Also report server-to-server asynchronously (main VPS deduplicates idempotently via `sid`)
    if (mainServerUrl) {
      void reportResultToMainServer(mainServerUrl, receipt);
    }
  };

  const httpServer = http.createServer((req, res) => {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname === '/healthz' || pathname === '/') {
      let totalPlayers = 0;
      for (const r of rooms.values()) totalPlayers += r.clients.size;
      const body = JSON.stringify({
        ok: true,
        service: 'anva-rift-cloud',
        rooms: rooms.size,
        players: totalPlayers,
        tickMs: RIFT_TICK_MS,
      });
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      res.end(body);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Not found' }));
  });

  // Disable Nagle's algorithm & enable TCP keep-alive for minimum WebSocket RTT
  httpServer.on('connection', (tcpSocket) => {
    tcpSocket.setNoDelay(true);
    tcpSocket.setKeepAlive(true, 15_000);
  });

  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 2048,
  });

  httpServer.on('upgrade', (req, socket, head) => {
    const rawUrl = req.url || '';
    if (!rawUrl.startsWith('/ws-rift')) {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }

    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim().replace(/\/+$/, '') : '';
    if (allowedOriginSet.size > 0 && origin && !allowedOriginSet.has(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    let ticketStr = '';
    try {
      const parsed = new URL(rawUrl, `http://${req.headers.host || 'localhost'}`);
      ticketStr = parsed.searchParams.get('ticket') || '';
    } catch {
      ticketStr = '';
    }

    const ticket = verifyRiftCloudTicket(ticketStr, secret);
    if (!ticket) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    pruneUsedSessions();
    if (usedSessionIds.has(ticket.sid)) {
      socket.write('HTTP/1.1 409 Conflict\r\n\r\n');
      socket.destroy();
      return;
    }
    usedSessionIds.set(ticket.sid, Math.max(ticket.exp, Date.now() + 120_000));

    wss.handleUpgrade(req, socket, head, (ws) => {
      const runtime = ensureRoomRunning(ticket.roomId);

      // Cleanly replace any prior stale Cloud Run session for the same user
      const prev = runtime.clients.get(ticket.uid);
      if (prev) {
        finalizeClientSession(runtime, prev, false);
        try {
          prev.ws.close(1000, 'replaced');
        } catch {
          // ignore
        }
      }

      runtime.arena.joinPlayer({
        id: ticket.uid,
        name: ticket.name,
        avatarId: ticket.avatarId,
        customAvatarUrl: ticket.customAvatarUrl ?? null,
        color: ticket.color,
        isNotri: Boolean(ticket.isNotri),
        isNotriPro: Boolean(ticket.isNotriPro),
        notriStyle: ticket.notriStyle ?? undefined,
      });

      const client: CloudPlayerClient = {
        ws,
        ticket,
        sentNetIds: new Set<number>(),
        finalized: false,
      };
      runtime.clients.set(ticket.uid, client);

      // Immediately deliver keyframe snapshot (and seed delta tracker so tick #1 is already tiny binary!)
      const snapshot = runtime.arena.getSnapshotForPlayer(ticket.uid, true);
      ws.send(
        JSON.stringify({
          type: 'init',
          selfId: ticket.uid,
          sessionId: ticket.sid,
          tickMs: RIFT_TICK_MS,
          snapshot,
        })
      );

      ws.on('message', (data, isBinary) => {
        if (client.finalized || !isBinary) return;
        const buf = Buffer.isBuffer(data)
          ? data
          : Array.isArray(data)
          ? Buffer.concat(data)
          : Buffer.from(data as ArrayBuffer);
        if (buf.length === 0) return;
        const op = buf.readUInt8(0);

        if (op === RIFT_BIN_OP_PING && buf.length >= 5) {
          if (ws.readyState === RawWebSocket.OPEN) {
            ws.send(buf, { binary: true });
          }
          return;
        }
        if (op === RIFT_BIN_OP_INPUT && buf.length >= 5) {
          runtime.arena.setPlayerInput(ticket.uid, buf.readUInt16LE(1), buf.readUInt16LE(3));
          return;
        }
        if (op === RIFT_BIN_OP_SPLIT && buf.length >= 5) {
          runtime.arena.setPlayerInput(ticket.uid, buf.readUInt16LE(1), buf.readUInt16LE(3));
          runtime.arena.splitPlayer(ticket.uid);
          return;
        }
        if (op === RIFT_BIN_OP_EJECT && buf.length >= 5) {
          runtime.arena.setPlayerInput(ticket.uid, buf.readUInt16LE(1), buf.readUInt16LE(3));
          runtime.arena.ejectPlayerMass(ticket.uid);
          return;
        }
        if (op === RIFT_BIN_OP_RESPAWN) {
          runtime.arena.respawnPlayer(ticket.uid);
          return;
        }
        if (op === RIFT_BIN_OP_LEAVE) {
          finalizeClientSession(runtime, client, true);
        }
      });

      const onDisconnect = () => {
        finalizeClientSession(runtime, client, false);
      };
      ws.on('close', onDisconnect);
      ws.on('error', onDisconnect);
    });
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, host, () => {
      httpServer.off('error', reject);
      resolve();
    });
  });

  const addr = httpServer.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  console.log(`[anva-rift-cloud] listening on ${host}:${actualPort} (tick=${RIFT_TICK_MS}ms)`);

  const close = async () => {
    for (const runtime of Array.from(rooms.values())) {
      for (const client of Array.from(runtime.clients.values())) {
        finalizeClientSession(runtime, client, false);
        try {
          client.ws.close(1001, 'server-shutdown');
        } catch {
          // ignore
        }
      }
      if (runtime.tickTimer) {
        clearTimeout(runtime.tickTimer);
        runtime.tickTimer = null;
      }
    }
    rooms.clear();
    wss.close();
    await new Promise<void>((res) => httpServer.close(() => res()));
  };

  return { httpServer, port: actualPort, close };
}

const isMainEntry =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  fileURLToPath(import.meta.url) === process.argv[1];

if (isMainEntry) {
  startRiftCloudServer()
    .then((srv) => {
      const shutdown = () => {
        void srv.close().finally(() => process.exit(0));
      };
      process.on('SIGTERM', shutdown);
      process.on('SIGINT', shutdown);
    })
    .catch((err) => {
      console.error('[anva-rift-cloud] fatal startup error:', err);
      process.exit(1);
    });
}
