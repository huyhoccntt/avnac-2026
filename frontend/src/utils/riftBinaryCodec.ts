import {
  RIFT_BIN_OP_DELTA,
  type RiftCompactFoodTuple,
  type RiftCompactHazardTuple,
  type RiftCompactPlayerTuple,
  type RiftDeltaPacket,
  type RiftLeaderboardEntry,
  type RiftPlayerProfilePacket,
  type RiftVisualEvent,
} from '../types/rift.ts';

const FLAG_FULL_FOODS = 1 << 0;
const FLAG_FOODS_ADDED = 1 << 1;
const FLAG_FOODS_REMOVED = 1 << 2;
const FLAG_HAZARDS = 1 << 3;
const FLAG_EJECTED = 1 << 4;
const FLAG_RADAR = 1 << 5;
const FLAG_DICT = 1 << 6;
const FLAG_JSON_TAIL = 1 << 7;

const PFLAG_ALIVE = 1 << 0;
const PFLAG_SPEED = 1 << 1;
const PFLAG_BLIND = 1 << 2;
const PFLAG_SLOW = 1 << 3;

const X_QUANT = 6; // 10,000 * 6 = 60,000 <= 65,535 (0.167px precision)
const Y_QUANT = 3; // 20,000 * 3 = 60,000 <= 65,535 (0.333px precision)
const R_QUANT = 10; // up to 6,553.5px radius (0.1px precision)

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export interface RiftBinaryEncodeContext {
  getNetId: (playerId: string) => number;
  sentNetIds: Set<number>;
}

export interface RiftBinaryDecodeContext {
  netIdToPlayerId: Map<number, string>;
}

interface RareTailPayload {
  pr?: RiftPlayerProfilePacket[];
  pl?: string[];
  lb?: RiftLeaderboardEntry[];
  ev?: RiftVisualEvent[];
}

function clampU8(v: number): number {
  const n = Math.round(v);
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

function clampU16(v: number): number {
  const n = Math.round(v);
  return n < 0 ? 0 : n > 65535 ? 65535 : n;
}

function clampU32(v: number): number {
  const n = Math.round(v);
  return n < 0 ? 0 : n > 0xffffffff ? 0xffffffff : n;
}

/**
 * Encodes a 30Hz `RiftDeltaPacket` into a compact binary frame (`RIFT_BIN_OP_DELTA = 0x10`).
 * Typical steady-state size is ~200–380 bytes with zero JSON parsing on routine ticks.
 */
export function encodeRiftDeltaBinary(
  delta: RiftDeltaPacket,
  ctx: RiftBinaryEncodeContext
): Uint8Array {
  let flags = 0;
  if (delta.ff === 1) flags |= FLAG_FULL_FOODS;
  if (delta.fa && delta.fa.length > 0) flags |= FLAG_FOODS_ADDED;
  if (delta.fr && delta.fr.length > 0) flags |= FLAG_FOODS_REMOVED;
  if (delta.h && delta.h.length > 0) flags |= FLAG_HAZARDS;
  if (delta.e && delta.e.length > 0) flags |= FLAG_EJECTED;
  if (delta.rh && delta.rh.length > 0) flags |= FLAG_RADAR;

  // Determine any player IDs not yet announced in this connection's netId dictionary
  const dictEntries: Array<{ nid: number; idBytes: Uint8Array }> = [];
  const playerNetIds = new Array<number>(delta.p.length);
  for (let i = 0; i < delta.p.length; i += 1) {
    const pid = delta.p[i][0];
    const nid = ctx.getNetId(pid);
    playerNetIds[i] = nid;
    if (!ctx.sentNetIds.has(nid)) {
      ctx.sentNetIds.add(nid);
      dictEntries.push({ nid, idBytes: textEncoder.encode(pid) });
    }
  }
  if (dictEntries.length > 0) flags |= FLAG_DICT;

  let jsonTailBytes: Uint8Array | null = null;
  if (
    (delta.pr && delta.pr.length > 0) ||
    (delta.pl && delta.pl.length > 0) ||
    (delta.lb && delta.lb.length > 0) ||
    (delta.ev && delta.ev.length > 0)
  ) {
    const tail: RareTailPayload = {};
    if (delta.pr && delta.pr.length > 0) tail.pr = delta.pr;
    if (delta.pl && delta.pl.length > 0) tail.pl = delta.pl;
    if (delta.lb && delta.lb.length > 0) tail.lb = delta.lb;
    if (delta.ev && delta.ev.length > 0) tail.ev = delta.ev;
    jsonTailBytes = textEncoder.encode(JSON.stringify(tail));
    flags |= FLAG_JSON_TAIL;
  }

  const ejectedColorBytes: Uint8Array[] = [];
  let ejectedBytesTotal = 0;
  if (delta.e && delta.e.length > 0) {
    ejectedBytesTotal = 2;
    for (let i = 0; i < delta.e.length; i += 1) {
      const cb = textEncoder.encode(delta.e[i][4] || '#38BDF8');
      ejectedColorBytes.push(cb);
      ejectedBytesTotal += 10 + cb.length;
    }
  }

  // Compute exact output buffer size in one pass (single allocation!)
  let totalBytes = 12; // Header: op(1) + flags(1) + seq(4) + tMod(4) + hc(2)
  if (dictEntries.length > 0) {
    totalBytes += 1;
    for (const d of dictEntries) totalBytes += 3 + d.idBytes.length;
  }
  totalBytes += 1; // playerCount
  for (let i = 0; i < delta.p.length; i += 1) {
    const row = delta.p[i];
    const speedMs = row[5];
    const blindMs = row[6];
    const slowMs = row[7];
    const cellCount = Math.floor(row[8].length / 6);
    totalBytes +=
      16 +
      (speedMs > 0 ? 2 : 0) +
      (blindMs > 0 ? 2 : 0) +
      (slowMs > 0 ? 2 : 0) +
      cellCount * 13;
  }
  if (delta.fa && delta.fa.length > 0) totalBytes += 2 + delta.fa.length * 10;
  if (delta.fr && delta.fr.length > 0) totalBytes += 2 + delta.fr.length * 4;
  if (delta.h && delta.h.length > 0) totalBytes += 1 + delta.h.length * 10;
  totalBytes += ejectedBytesTotal;
  if (delta.rh && delta.rh.length > 0) totalBytes += 1 + delta.rh.length * 4;
  if (jsonTailBytes) totalBytes += 4 + jsonTailBytes.length;

  const out = new Uint8Array(totalBytes);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  let off = 0;

  // Header
  view.setUint8(off++, RIFT_BIN_OP_DELTA);
  view.setUint8(off++, flags);
  view.setUint32(off, clampU32(delta.seq), true); off += 4;
  view.setUint32(off, delta.t >>> 0, true); off += 4;
  view.setUint16(off, clampU16(delta.hc), true); off += 2;

  // Dict
  if (dictEntries.length > 0) {
    view.setUint8(off++, clampU8(dictEntries.length));
    for (const d of dictEntries) {
      view.setUint16(off, clampU16(d.nid), true); off += 2;
      view.setUint8(off++, clampU8(d.idBytes.length));
      out.set(d.idBytes, off); off += d.idBytes.length;
    }
  }

  // Players
  view.setUint8(off++, clampU8(delta.p.length));
  for (let i = 0; i < delta.p.length; i += 1) {
    const row = delta.p[i];
    const alive = row[1] === 1;
    const totalMass = row[2];
    const peakMass = row[3];
    const gameXp = row[4];
    const speedMs = row[5];
    const blindMs = row[6];
    const slowMs = row[7];
    const flat = row[8];
    const cellCount = Math.min(255, Math.floor(flat.length / 6));

    let pFlags = 0;
    if (alive) pFlags |= PFLAG_ALIVE;
    if (speedMs > 0) pFlags |= PFLAG_SPEED;
    if (blindMs > 0) pFlags |= PFLAG_BLIND;
    if (slowMs > 0) pFlags |= PFLAG_SLOW;

    view.setUint16(off, clampU16(playerNetIds[i]), true); off += 2;
    view.setUint8(off++, pFlags);
    view.setUint32(off, clampU32(totalMass), true); off += 4;
    view.setUint32(off, clampU32(peakMass), true); off += 4;
    view.setUint32(off, clampU32(gameXp), true); off += 4;
    if (speedMs > 0) {
      view.setUint16(off, clampU16(speedMs), true); off += 2;
    }
    if (blindMs > 0) {
      view.setUint16(off, clampU16(blindMs), true); off += 2;
    }
    if (slowMs > 0) {
      view.setUint16(off, clampU16(slowMs), true); off += 2;
    }
    view.setUint8(off++, cellCount);

    for (let c = 0; c < cellCount; c += 1) {
      const base = c * 6;
      view.setUint32(off, clampU32(flat[base]), true); off += 4;
      view.setUint16(off, clampU16(flat[base + 1] * X_QUANT), true); off += 2;
      view.setUint16(off, clampU16(flat[base + 2] * Y_QUANT), true); off += 2;
      view.setUint16(off, clampU16(flat[base + 3] * R_QUANT), true); off += 2;
      view.setUint16(off, clampU16(flat[base + 4]), true); off += 2;
      view.setUint8(off++, flat[base + 5] ? 1 : 0);
    }
  }

  // Added foods (4-bit palette index + 4-bit food kindCode supports up to 16 item kinds!)
  if (delta.fa && delta.fa.length > 0) {
    view.setUint16(off, clampU16(delta.fa.length), true); off += 2;
    for (let i = 0; i < delta.fa.length; i += 1) {
      const f = delta.fa[i];
      view.setUint32(off, clampU32(f[0]), true); off += 4;
      view.setUint16(off, clampU16(f[1]), true); off += 2;
      view.setUint16(off, clampU16(f[2]), true); off += 2;
      view.setUint8(off++, clampU8(f[3]));
      view.setUint8(off++, (f[4] & 0x0f) | ((f[5] & 0x0f) << 4));
    }
  }

  // Removed foods
  if (delta.fr && delta.fr.length > 0) {
    view.setUint16(off, clampU16(delta.fr.length), true); off += 2;
    for (let i = 0; i < delta.fr.length; i += 1) {
      view.setUint32(off, clampU32(delta.fr[i]), true); off += 4;
    }
  }

  // Visible AETHER & Mother-Cell hazards (10 bytes each: id:u32, x:u16, y:u16, r:u8, kindCode:u8)
  if (delta.h && delta.h.length > 0) {
    view.setUint8(off++, clampU8(delta.h.length));
    for (let i = 0; i < delta.h.length; i += 1) {
      const h = delta.h[i];
      view.setUint32(off, clampU32(h[0]), true); off += 4;
      view.setUint16(off, clampU16(h[1]), true); off += 2;
      view.setUint16(off, clampU16(h[2]), true); off += 2;
      view.setUint8(off++, clampU8(h[3]));
      view.setUint8(off++, h[4] === 1 ? 1 : 0);
    }
  }

  // Visible ejected shards
  if (delta.e && delta.e.length > 0) {
    view.setUint16(off, clampU16(delta.e.length), true); off += 2;
    for (let i = 0; i < delta.e.length; i += 1) {
      const e = delta.e[i];
      const cb = ejectedColorBytes[i];
      view.setUint32(off, clampU32(e[0]), true); off += 4;
      view.setUint16(off, clampU16(e[1]), true); off += 2;
      view.setUint16(off, clampU16(e[2]), true); off += 2;
      view.setUint8(off++, clampU8(e[3]));
      view.setUint8(off++, clampU8(cb.length));
      out.set(cb, off); off += cb.length;
    }
  }

  // Radar hazards
  if (delta.rh && delta.rh.length > 0) {
    view.setUint8(off++, clampU8(delta.rh.length));
    for (let i = 0; i < delta.rh.length; i += 1) {
      view.setUint16(off, clampU16(delta.rh[i][0]), true); off += 2;
      view.setUint16(off, clampU16(delta.rh[i][1]), true); off += 2;
    }
  }

  // Rare JSON tail
  if (jsonTailBytes) {
    view.setUint32(off, jsonTailBytes.length, true); off += 4;
    out.set(jsonTailBytes, off);
  }

  return out;
}

/**
 * Decodes a binary `RIFT_BIN_OP_DELTA (0x10)` frame back into a `RiftDeltaPacket`.
 */
export function decodeRiftDeltaBinary(
  buffer: ArrayBuffer | Uint8Array,
  ctx: RiftBinaryDecodeContext
): RiftDeltaPacket | null {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength < 13) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = 0;

  const op = view.getUint8(off++);
  if (op !== RIFT_BIN_OP_DELTA) return null;

  const flags = view.getUint8(off++);
  const seq = view.getUint32(off, true); off += 4;
  const tLow = view.getUint32(off, true); off += 4;
  const hc = view.getUint16(off, true); off += 2;

  // Reconstruct full ms timestamp using local high bits
  const now = Date.now();
  const baseHigh = Math.floor(now / 0x100000000) * 0x100000000;
  const t = baseHigh + tLow;

  // Dict
  if (flags & FLAG_DICT) {
    const dictCount = view.getUint8(off++);
    for (let i = 0; i < dictCount; i += 1) {
      const nid = view.getUint16(off, true); off += 2;
      const len = view.getUint8(off++);
      const idStr = textDecoder.decode(bytes.subarray(off, off + len));
      off += len;
      ctx.netIdToPlayerId.set(nid, idStr);
    }
  }

  // Players
  const playerCount = view.getUint8(off++);
  const p: RiftCompactPlayerTuple[] = new Array(playerCount);
  for (let i = 0; i < playerCount; i += 1) {
    const nid = view.getUint16(off, true); off += 2;
    const pFlags = view.getUint8(off++);
    const totalMass = view.getUint32(off, true); off += 4;
    const peakMass = view.getUint32(off, true); off += 4;
    const gameXp = view.getUint32(off, true); off += 4;
    const speedMs = pFlags & PFLAG_SPEED ? view.getUint16(off, true) : 0;
    if (pFlags & PFLAG_SPEED) off += 2;
    const blindMs = pFlags & PFLAG_BLIND ? view.getUint16(off, true) : 0;
    if (pFlags & PFLAG_BLIND) off += 2;
    const slowMs = pFlags & PFLAG_SLOW ? view.getUint16(off, true) : 0;
    if (pFlags & PFLAG_SLOW) off += 2;
    const cellCount = view.getUint8(off++);

    const flat: number[] = new Array(cellCount * 6);
    for (let c = 0; c < cellCount; c += 1) {
      const base = c * 6;
      flat[base] = view.getUint32(off, true); off += 4;
      flat[base + 1] = Math.round((view.getUint16(off, true) / X_QUANT) * 10) / 10; off += 2;
      flat[base + 2] = Math.round((view.getUint16(off, true) / Y_QUANT) * 10) / 10; off += 2;
      flat[base + 3] = view.getUint16(off, true) / R_QUANT; off += 2;
      flat[base + 4] = view.getUint16(off, true); off += 2;
      flat[base + 5] = view.getUint8(off++);
    }

    const pid = ctx.netIdToPlayerId.get(nid) ?? `p_${nid}`;
    p[i] = [
      pid,
      pFlags & PFLAG_ALIVE ? 1 : 0,
      totalMass,
      peakMass,
      gameXp,
      speedMs,
      blindMs,
      slowMs,
      flat,
    ];
  }

  const delta: RiftDeltaPacket = { t, seq, hc, p };
  if (flags & FLAG_FULL_FOODS) delta.ff = 1;

  if (flags & FLAG_FOODS_ADDED) {
    const count = view.getUint16(off, true); off += 2;
    const fa: RiftCompactFoodTuple[] = new Array(count);
    for (let i = 0; i < count; i += 1) {
      const id = view.getUint32(off, true); off += 4;
      const x = view.getUint16(off, true); off += 2;
      const y = view.getUint16(off, true); off += 2;
      const r = view.getUint8(off++);
      const packed = view.getUint8(off++);
      fa[i] = [id, x, y, r, packed & 0x0f, ((packed >> 4) & 0x0f) as 0 | 1 | 2 | 3 | 4];
    }
    delta.fa = fa;
  }

  if (flags & FLAG_FOODS_REMOVED) {
    const count = view.getUint16(off, true); off += 2;
    const fr: number[] = new Array(count);
    for (let i = 0; i < count; i += 1) {
      fr[i] = view.getUint32(off, true); off += 4;
    }
    delta.fr = fr;
  }

  if (flags & FLAG_HAZARDS) {
    const count = view.getUint8(off++);
    const h: RiftCompactHazardTuple[] = new Array(count);
    for (let i = 0; i < count; i += 1) {
      const id = view.getUint32(off, true); off += 4;
      const x = view.getUint16(off, true); off += 2;
      const y = view.getUint16(off, true); off += 2;
      const r = view.getUint8(off++);
      const kindCode = view.getUint8(off++) === 1 ? 1 : 0;
      h[i] = [id, x, y, r, kindCode];
    }
    delta.h = h;
  } else {
    delta.h = [];
  }

  if (flags & FLAG_EJECTED) {
    const count = view.getUint16(off, true); off += 2;
    const e: Array<[number, number, number, number, string]> = new Array(count);
    for (let i = 0; i < count; i += 1) {
      const id = view.getUint32(off, true); off += 4;
      const x = view.getUint16(off, true); off += 2;
      const y = view.getUint16(off, true); off += 2;
      const r = view.getUint8(off++);
      const cLen = view.getUint8(off++);
      const color = textDecoder.decode(bytes.subarray(off, off + cLen));
      off += cLen;
      e[i] = [id, x, y, r, color];
    }
    delta.e = e;
  }

  if (flags & FLAG_RADAR) {
    const count = view.getUint8(off++);
    const rh: Array<[number, number]> = new Array(count);
    for (let i = 0; i < count; i += 1) {
      const x = view.getUint16(off, true); off += 2;
      const y = view.getUint16(off, true); off += 2;
      rh[i] = [x, y];
    }
    delta.rh = rh;
  }

  if (flags & FLAG_JSON_TAIL) {
    const jsonLen = view.getUint32(off, true); off += 4;
    const tailStr = textDecoder.decode(bytes.subarray(off, off + jsonLen));
    const tail = JSON.parse(tailStr) as RareTailPayload;
    if (tail.pr) delta.pr = tail.pr;
    if (tail.pl) delta.pl = tail.pl;
    if (tail.lb) delta.lb = tail.lb;
    if (tail.ev) delta.ev = tail.ev;
  }

  return delta;
}
