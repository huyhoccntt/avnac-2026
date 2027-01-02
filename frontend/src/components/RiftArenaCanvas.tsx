import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crown, EyeOff, LogOut, RotateCcw, Snail, Users, Zap } from 'lucide-react';
import { getChibiById } from '../data/chibiRoster';
import { getCachedTransparentSpriteUrl, getTransparentSpriteUrl } from '../utils/spriteCutout';
import {
  RIFT_ARENA_HEIGHT,
  RIFT_ARENA_WIDTH,
  RIFT_HAZARD_MIN_RADIUS,
  RIFT_HAZARD_TRIGGER_RATIO,
  riftFoodCodeToKind,
  riftHazardCodeToKind,
  type RiftDeltaPacket,
  type RiftFoodPacket,
  type RiftLeaderboardEntry,
  type RiftPlayerPacket,
  type RiftPlayerProfilePacket,
  type RiftStateSnapshot,
  type RiftVisualEvent,
} from '../types/rift';

interface RiftArenaCanvasProps {
  selfId: string;
  initialSnapshot: RiftStateSnapshot | null;
  onSubscribeStream: (handlers: {
    onFull: (snap: RiftStateSnapshot) => void;
    onDelta: (delta: RiftDeltaPacket) => void;
  }) => () => void;
  onSendInput: (worldX: number, worldY: number) => void;
  onSplit: (worldX?: number, worldY?: number) => void;
  onEject: (worldX?: number, worldY?: number) => void;
  onRespawn: () => void;
  onPing: () => Promise<{ rttMs: number; transport: string } | null>;
  onExit: () => void;
}

const FOOD_PALETTE = [
  '#38BDF8', // Cyan Anva
  '#60A5FA', // Electric Blue
  '#FACC15', // Endfield Signal Yellow
  '#818CF8', // Cosmic Indigo
  '#F472B6', // Nôtri Rose
  '#34D399', // Mint Signal
];

const USER_ZOOM_MIN = 0.72;
const USER_ZOOM_MAX = 1.32;

interface StarSpec {
  x: number;
  y: number;
  size: number;
  depth: number;
  alpha: number;
  tint: string;
}

interface SmoothCell {
  id: number;
  ownerId: string;
  /** Rendered smooth/predicted world position */
  x: number;
  y: number;
  r: number;
  /** Latest authoritative server target position & estimated velocity (px/ms) */
  tx: number;
  ty: number;
  tr: number;
  vx: number;
  vy: number;
  lastServerAt: number;
  m: number;
  rm: 0 | 1;
}

interface ShockwaveFx {
  kind: RiftVisualEvent['kind'];
  x: number;
  y: number;
  r: number;
  bornAt: number;
  durationMs: number;
}

interface HudViewState {
  humanCount: number;
  width: number;
  height: number;
  selfAlive: boolean;
  hasSelf: boolean;
  totalMass: number;
  peakMass: number;
  cellCount: number;
  gameXp: number;
  gameTier: number;
  gameTierProgress: number;
  speedBoostSec: number;
  blindSec: number;
  slowSec: number;
  eatenByName: string | null;
  leaderboard: RiftLeaderboardEntry[];
  radarHazards: Array<[number, number]>;
  radarPlayers: Array<{ id: string; x: number; y: number; isSelf: boolean }>;
}

/** Pure client-side mirror of Rift-only game tier calculation (no server dependency). */
function computeClientGameTier(gameXp: number): { tier: number; progress: number } {
  const safeXp = Math.max(0, Number.isFinite(gameXp) ? gameXp : 0);
  let tier = 1;
  let floor = 0;
  let span = 30;
  while (safeXp >= floor + span && tier < 99) {
    floor += span;
    tier += 1;
    span = Math.round(30 + (tier - 1) * 28);
  }
  const progress = span > 0 ? Math.max(0, Math.min(1, (safeXp - floor) / span)) : 1;
  return { tier, progress };
}

/** Sparse, calm starfield (~38 stars) to reduce visual noise & keep 60fps silky smooth. */
function buildSparseStars(count: number): StarSpec[] {
  const stars: StarSpec[] = [];
  const tints = ['#E2E8F0', '#BAE6FD', '#C7D2FE', '#FEF08A'];
  let seed = 133791;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < count; i += 1) {
    stars.push({
      x: rand(),
      y: rand(),
      size: 1.0 + rand() * 1.4,
      depth: 0.05 + rand() * 0.14,
      alpha: 0.25 + rand() * 0.42,
      tint: tints[Math.floor(rand() * tints.length)],
    });
  }
  return stars;
}

function resolveRawAvatarUrl(avatarId: string, customAvatarUrl?: string | null): {
  url: string;
  isCustom: boolean;
} {
  if (customAvatarUrl && customAvatarUrl.trim().length > 0) {
    return { url: customAvatarUrl, isCustom: true };
  }
  const chibi = getChibiById(avatarId);
  return { url: chibi.avatarImage ?? chibi.image, isCustom: false };
}

function buildHudStateFromSnapshot(snap: RiftStateSnapshot, selfId: string): HudViewState {
  const selfP = snap.players.find((p) => p.id === selfId) ?? null;
  const radarPlayers: Array<{ id: string; x: number; y: number; isSelf: boolean }> = [];
  for (const p of snap.players) {
    if (!p.alive || p.cells.length === 0) continue;
    radarPlayers.push({
      id: p.id,
      x: p.cells[0].x,
      y: p.cells[0].y,
      isSelf: p.id === selfId,
    });
  }
  return {
    humanCount: snap.humanCount,
    width: snap.width,
    height: snap.height,
    selfAlive: selfP ? selfP.alive : true,
    hasSelf: Boolean(selfP),
    totalMass: selfP?.totalMass ?? 0,
    peakMass: selfP?.peakMass ?? 0,
    cellCount: selfP?.cells.length ?? 0,
    gameXp: selfP?.gameXp ?? 0,
    gameTier: selfP?.gameTier ?? 1,
    gameTierProgress: selfP?.gameTierProgress ?? 0,
    speedBoostSec: selfP?.speedBoostMs ? Math.ceil(selfP.speedBoostMs / 1000) : 0,
    blindSec: selfP?.blindMs ? Math.ceil(selfP.blindMs / 1000) : 0,
    slowSec: selfP?.slowMs ? Math.ceil(selfP.slowMs / 1000) : 0,
    eatenByName: selfP?.eatenByName ?? null,
    leaderboard: snap.leaderboard,
    radarHazards: snap.radarHazards ?? snap.hazards.map((h) => [h.x, h.y] as [number, number]),
    radarPlayers,
  };
}

interface PrebakedSprites {
  speed: HTMLCanvasElement;
  slow: HTMLCanvasElement;
  exp: HTMLCanvasElement;
  blind: HTMLCanvasElement;
  aether: HTMLCanvasElement;
  mother: HTMLCanvasElement;
  planets: Record<string, HTMLCanvasElement>;
}

/**
 * Generates funny Agar.io-style cartoon planet avatars onto offscreen canvases (zero network latency).
 */
function createCartoonPlanetSprites(): Record<string, HTMLCanvasElement> {
  const planets: Record<string, HTMLCanvasElement> = {};
  const SIZE = 220;
  const C = SIZE / 2;
  const R = 104;

  const makePlanet = (
    id: string,
    drawBody: (ctx: CanvasRenderingContext2D) => void,
    drawFace: (ctx: CanvasRenderingContext2D) => void
  ) => {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.beginPath();
    ctx.arc(C, C, R, 0, Math.PI * 2);
    ctx.clip();
    drawBody(ctx);
    // Soft cartoon top-left specular highlight & subtle lower rim shade
    const gloss = ctx.createRadialGradient(C - 34, C - 38, 8, C, C, R * 1.1);
    gloss.addColorStop(0, 'rgba(255,255,255,0.28)');
    gloss.addColorStop(0.55, 'rgba(255,255,255,0)');
    gloss.addColorStop(1, 'rgba(2,6,23,0.34)');
    ctx.fillStyle = gloss;
    ctx.fillRect(0, 0, SIZE, SIZE);
    drawFace(ctx);
    ctx.restore();
    planets[id] = canvas;
  };

  const drawGooglyEye = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    px: number,
    py: number
  ) => {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(x + px, y + py, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x + px - r * 0.14, y + py - r * 0.14, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
  };

  // Earth: bright blue ocean + green continents + derpy happy eyes & grin
  makePlanet(
    'planet_earth',
    (ctx) => {
      ctx.fillStyle = '#1D8FE1';
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = '#22C55E';
      const blobs: Array<[number, number, number, number, number]> = [
        [62, 66, 42, 26, 0.3],
        [162, 74, 34, 24, -0.4],
        [70, 152, 36, 22, -0.25],
        [156, 154, 40, 26, 0.25],
        [114, 34, 26, 14, 0.1],
      ];
      for (const [bx, by, rx, ry, rot] of blobs) {
        ctx.beginPath();
        ctx.ellipse(bx, by, rx, ry, rot, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.beginPath();
      ctx.ellipse(46, 114, 20, 8, 0.1, 0, Math.PI * 2);
      ctx.ellipse(174, 120, 22, 8, -0.1, 0, Math.PI * 2);
      ctx.fill();
    },
    (ctx) => {
      drawGooglyEye(ctx, C - 28, C - 10, 19, 5, -2);
      drawGooglyEye(ctx, C + 28, C - 14, 22, -5, 3);
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(C, C + 18, 24, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      ctx.fillStyle = '#F43F5E';
      ctx.beginPath();
      ctx.ellipse(C + 10, C + 40, 10, 7, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  );

  // Mars: rusty red craters + fierce grumpy cartoon eyebrows
  makePlanet(
    'planet_mars',
    (ctx) => {
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = '#991B1B';
      for (const [cx, cy, cr] of [
        [56, 56, 18],
        [164, 62, 14],
        [64, 162, 20],
        [162, 152, 16],
        [114, 184, 12],
      ]) {
        ctx.beginPath();
        ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.ellipse(110, 40, 38, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    },
    (ctx) => {
      drawGooglyEye(ctx, C - 27, C - 6, 18, 4, 2);
      drawGooglyEye(ctx, C + 27, C - 6, 18, -4, 2);
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(C - 48, C - 32);
      ctx.lineTo(C - 8, C - 18);
      ctx.moveTo(C + 48, C - 32);
      ctx.lineTo(C + 8, C - 18);
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(C, C + 44, 22, 1.18 * Math.PI, 1.82 * Math.PI);
      ctx.stroke();
    }
  );

  // Moon: silver craters + sleepy chill eyelids & tiny 'o' mouth
  makePlanet(
    'planet_moon',
    (ctx) => {
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = '#94A3B8';
      for (const [cx, cy, cr] of [
        [58, 66, 20],
        [164, 58, 15],
        [154, 160, 22],
        [62, 156, 15],
        [114, 42, 12],
      ]) {
        ctx.beginPath();
        ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    (ctx) => {
      drawGooglyEye(ctx, C - 28, C - 6, 18, 0, 5);
      drawGooglyEye(ctx, C + 28, C - 6, 18, 0, 5);
      // Heavy sleepy eyelids
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(C - 52, C - 28, 104, 18);
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(C - 47, C - 10);
      ctx.lineTo(C - 9, C - 10);
      ctx.moveTo(C + 9, C - 10);
      ctx.lineTo(C + 47, C - 10);
      ctx.stroke();
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.ellipse(C, C + 30, 10, 13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  );

  // Saturn: golden stripes + tilted ring band + cool cartoon sunglasses
  makePlanet(
    'planet_saturn',
    (ctx) => {
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = '#EAB308';
      ctx.fillRect(0, 48, SIZE, 22);
      ctx.fillRect(0, 140, SIZE, 26);
      ctx.fillStyle = '#FEF08A';
      ctx.fillRect(0, 96, SIZE, 18);
      // Diagonal Saturn ring
      ctx.save();
      ctx.translate(C, C + 24);
      ctx.rotate(-0.24);
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.ellipse(0, 0, 118, 22, 0, 0, Math.PI);
      ctx.stroke();
      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 118, 22, 0, 0, Math.PI);
      ctx.stroke();
      ctx.restore();
    },
    (ctx) => {
      // Cool shades
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(C - 56, C - 28, 48, 28);
      ctx.fillRect(C + 8, C - 28, 48, 28);
      ctx.fillRect(C - 8, C - 20, 16, 7);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(C - 48, C - 23, 14, 6);
      ctx.fillRect(C + 16, C - 23, 14, 6);
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(C - 18, C + 20);
      ctx.quadraticCurveTo(C + 6, C + 32, C + 26, C + 14);
      ctx.stroke();
    }
  );

  // Jupiter: orange/cream gas bands + Great Red Spot + huge excited toothy grin
  makePlanet(
    'planet_jupiter',
    (ctx) => {
      ctx.fillStyle = '#FED7AA';
      ctx.fillRect(0, 0, SIZE, SIZE);
      const stripes: Array<[number, number, string]> = [
        [24, 24, '#EA580C'],
        [68, 20, '#F97316'],
        [112, 22, '#C2410C'],
        [156, 26, '#EA580C'],
      ];
      for (const [sy, sh, col] of stripes) {
        ctx.fillStyle = col;
        ctx.fillRect(0, sy, SIZE, sh);
      }
      ctx.fillStyle = '#B91C1C';
      ctx.beginPath();
      ctx.ellipse(158, 134, 24, 15, -0.15, 0, Math.PI * 2);
      ctx.fill();
    },
    (ctx) => {
      drawGooglyEye(ctx, C - 28, C - 18, 20, 3, 2);
      drawGooglyEye(ctx, C + 28, C - 18, 20, -3, 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(C, C + 16, 30, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  );

  // Venus: warm golden-peach clouds + cute wink & rosy cheeks
  makePlanet(
    'planet_venus',
    (ctx) => {
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = '#FDE68A';
      ctx.beginPath();
      ctx.ellipse(80, 62, 62, 20, 0.2, 0, Math.PI * 2);
      ctx.ellipse(145, 154, 58, 18, -0.2, 0, Math.PI * 2);
      ctx.fill();
    },
    (ctx) => {
      drawGooglyEye(ctx, C - 28, C - 8, 19, 4, 0);
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(C + 28, C - 4, 16, 1.1 * Math.PI, 1.9 * Math.PI);
      ctx.stroke();
      ctx.fillStyle = 'rgba(244,63,94,0.45)';
      ctx.beginPath();
      ctx.ellipse(C - 48, C + 18, 14, 8, 0, 0, Math.PI * 2);
      ctx.ellipse(C + 48, C + 18, 14, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(C - 9, C + 24, 10, 0, Math.PI);
      ctx.arc(C + 11, C + 24, 10, 0, Math.PI);
      ctx.stroke();
    }
  );

  // Neptune: deep cosmic blue swirls + chilly shivering cartoon face
  makePlanet(
    'planet_neptune',
    (ctx) => {
      ctx.fillStyle = '#2563EB';
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = '#1D4ED8';
      ctx.fillRect(0, 56, SIZE, 26);
      ctx.fillRect(0, 142, SIZE, 24);
      ctx.fillStyle = '#60A5FA';
      ctx.beginPath();
      ctx.ellipse(66, 128, 28, 11, 0.1, 0, Math.PI * 2);
      ctx.fill();
    },
    (ctx) => {
      drawGooglyEye(ctx, C - 26, C - 12, 18, 2, -2);
      drawGooglyEye(ctx, C + 26, C - 12, 18, -2, -2);
      // Chattering teeth zigzag
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 4;
      ctx.fillRect(C - 26, C + 20, 52, 18);
      ctx.strokeRect(C - 26, C + 20, 52, 18);
      ctx.beginPath();
      ctx.moveTo(C - 26, C + 29);
      ctx.lineTo(C + 26, C + 29);
      ctx.moveTo(C - 10, C + 20);
      ctx.lineTo(C - 10, C + 38);
      ctx.moveTo(C + 10, C + 20);
      ctx.lineTo(C + 10, C + 38);
      ctx.stroke();
    }
  );

  // Uranus: bright ice-cyan + goofy derpy eyes & silly tongue
  makePlanet(
    'planet_uranus',
    (ctx) => {
      ctx.fillStyle = '#22D3EE';
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = '#67E8F9';
      ctx.fillRect(0, 82, SIZE, 26);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.ellipse(C, C, 24, 112, 0.12, 0, Math.PI * 2);
      ctx.stroke();
    },
    (ctx) => {
      drawGooglyEye(ctx, C - 30, C - 14, 21, -6, 6);
      drawGooglyEye(ctx, C + 28, C - 6, 17, 5, -5);
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(C - 24, C + 22);
      ctx.quadraticCurveTo(C, C + 34, C + 24, C + 20);
      ctx.stroke();
      ctx.fillStyle = '#FB7185';
      ctx.beginPath();
      ctx.arc(C + 6, C + 34, 11, 0, Math.PI);
      ctx.fill();
      ctx.stroke();
    }
  );

  // Mercury: metallic cratered rock + hyper wide eyes & zigzag grin
  makePlanet(
    'planet_mercury',
    (ctx) => {
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = '#64748B';
      for (const [cx, cy, cr] of [
        [52, 62, 16],
        [168, 74, 18],
        [72, 166, 18],
        [152, 166, 14],
      ]) {
        ctx.beginPath();
        ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    (ctx) => {
      drawGooglyEye(ctx, C - 26, C - 12, 21, 0, 0);
      drawGooglyEye(ctx, C + 26, C - 12, 21, 0, 0);
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(C - 26, C + 28);
      ctx.lineTo(C - 13, C + 20);
      ctx.lineTo(C, C + 30);
      ctx.lineTo(C + 13, C + 20);
      ctx.lineTo(C + 26, C + 28);
      ctx.stroke();
    }
  );

  // Pluto: lavender-ice dwarf planet + famous pale heart patch + cute big eyes
  makePlanet(
    'planet_pluto',
    (ctx) => {
      ctx.fillStyle = '#8B5CF6';
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = '#DDD6FE';
      ctx.beginPath();
      ctx.arc(146, 134, 18, 0, Math.PI * 2);
      ctx.arc(166, 134, 18, 0, Math.PI * 2);
      ctx.moveTo(130, 140);
      ctx.lineTo(156, 174);
      ctx.lineTo(182, 140);
      ctx.fill();
    },
    (ctx) => {
      drawGooglyEye(ctx, C - 26, C - 10, 21, 4, -3);
      drawGooglyEye(ctx, C + 26, C - 10, 21, -4, -3);
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(C, C + 32, 14, 1.15 * Math.PI, 1.85 * Math.PI);
      ctx.stroke();
    }
  );

  // Sun: blazing golden solar body + bright flares + super cheerful face
  makePlanet(
    'planet_sun',
    (ctx) => {
      const grad = ctx.createRadialGradient(C, C, 18, C, C, R);
      grad.addColorStop(0, '#FEF08A');
      grad.addColorStop(0.65, '#FACC15');
      grad.addColorStop(1, '#EA580C');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, SIZE, SIZE);
    },
    (ctx) => {
      drawGooglyEye(ctx, C - 28, C - 12, 18, 2, 0);
      drawGooglyEye(ctx, C + 28, C - 12, 18, -2, 0);
      ctx.strokeStyle = '#7C2D12';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(C, C + 14, 28, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.stroke();
    }
  );

  return planets;
}

/**
 * Pre-bakes expensive Canvas2D gradients, dashed borders, and Endfield AETHER crystal geometry
 * ONCE into offscreen canvases so 60–144fps frames stamp them via fast GPU `drawImage`.
 */
function createPrebakedSprites(): PrebakedSprites {
  // 1. Speed Item (5%): radiating radial gradient + electric blue square + yellow border + chevron
  const speed = document.createElement('canvas');
  speed.width = 112;
  speed.height = 112;
  const sctx = speed.getContext('2d');
  if (sctx) {
    const cx = 56;
    const cy = 56;
    const r = 22;
    const half = r * 0.85;
    const haloR = r * 2.25;
    const grad = sctx.createRadialGradient(cx, cy, half * 0.25, cx, cy, haloR);
    grad.addColorStop(0, 'rgba(250, 204, 21, 0.92)');
    grad.addColorStop(0.42, 'rgba(56, 189, 248, 0.55)');
    grad.addColorStop(0.75, 'rgba(37, 99, 235, 0.22)');
    grad.addColorStop(1, 'rgba(37, 99, 235, 0)');
    sctx.fillStyle = grad;
    sctx.beginPath();
    sctx.arc(cx, cy, haloR, 0, Math.PI * 2);
    sctx.fill();
    sctx.fillStyle = '#38BDF8';
    sctx.fillRect(cx - half, cy - half, half * 2, half * 2);
    sctx.strokeStyle = '#FACC15';
    sctx.lineWidth = 2;
    sctx.strokeRect(cx - half, cy - half, half * 2, half * 2);
    sctx.strokeStyle = '#FFFFFF';
    sctx.lineWidth = 2;
    sctx.beginPath();
    sctx.moveTo(cx - 5, cy - 5);
    sctx.lineTo(cx + 1, cy);
    sctx.lineTo(cx - 5, cy + 5);
    sctx.moveTo(cx + 1, cy - 5);
    sctx.lineTo(cx + 7, cy);
    sctx.lineTo(cx + 1, cy + 5);
    sctx.stroke();
  }

  // 1b. Slow Debuff Item (1%, -50% movement speed): icy violet/indigo halo + reverse chevrons
  const slow = document.createElement('canvas');
  slow.width = 112;
  slow.height = 112;
  const slctx = slow.getContext('2d');
  if (slctx) {
    const cx = 56;
    const cy = 56;
    const r = 22;
    const half = r * 0.85;
    const haloR = r * 2.25;
    const grad = slctx.createRadialGradient(cx, cy, half * 0.25, cx, cy, haloR);
    grad.addColorStop(0, 'rgba(192, 132, 252, 0.9)');
    grad.addColorStop(0.45, 'rgba(139, 92, 246, 0.5)');
    grad.addColorStop(0.78, 'rgba(79, 70, 229, 0.22)');
    grad.addColorStop(1, 'rgba(79, 70, 229, 0)');
    slctx.fillStyle = grad;
    slctx.beginPath();
    slctx.arc(cx, cy, haloR, 0, Math.PI * 2);
    slctx.fill();
    slctx.fillStyle = '#4C1D95';
    slctx.fillRect(cx - half, cy - half, half * 2, half * 2);
    slctx.strokeStyle = '#C084FC';
    slctx.lineWidth = 2.2;
    slctx.strokeRect(cx - half, cy - half, half * 2, half * 2);
    // Double downward/reverse slow chevrons (<<)
    slctx.strokeStyle = '#F5D0FE';
    slctx.lineWidth = 2.2;
    slctx.beginPath();
    slctx.moveTo(cx + 5, cy - 5);
    slctx.lineTo(cx - 1, cy);
    slctx.lineTo(cx + 5, cy + 5);
    slctx.moveTo(cx - 1, cy - 5);
    slctx.lineTo(cx - 7, cy);
    slctx.lineTo(cx - 1, cy + 5);
    slctx.stroke();
  }

  // 2. +10% EXP Item (1%): dashed yellow frame + golden square + "+XP"
  const exp = document.createElement('canvas');
  exp.width = 76;
  exp.height = 76;
  const ectx = exp.getContext('2d');
  if (ectx) {
    const cx = 38;
    const cy = 38;
    const r = 24;
    const half = r * 0.82;
    const dashHalf = r * 1.25;
    ectx.fillStyle = 'rgba(250, 204, 21, 0.16)';
    ectx.fillRect(cx - dashHalf, cy - dashHalf, dashHalf * 2, dashHalf * 2);
    ectx.setLineDash([5, 4]);
    ectx.strokeStyle = '#FACC15';
    ectx.lineWidth = 2;
    ectx.strokeRect(cx - dashHalf, cy - dashHalf, dashHalf * 2, dashHalf * 2);
    ectx.setLineDash([]);
    ectx.fillStyle = '#FACC15';
    ectx.fillRect(cx - half, cy - half, half * 2, half * 2);
    ectx.fillStyle = '#111827';
    ectx.font = '800 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ectx.textAlign = 'center';
    ectx.textBaseline = 'middle';
    ectx.fillText('+XP', cx, cy + 0.5);
  }

  // 3. Dark-Crimson Blindness Debuff Item (0.5%)
  const blind = document.createElement('canvas');
  blind.width = 72;
  blind.height = 72;
  const bctx = blind.getContext('2d');
  if (bctx) {
    bctx.translate(36, 36);
    bctx.rotate(Math.PI / 4);
    const half = 22 * 0.86;
    bctx.fillStyle = '#2A040A';
    bctx.fillRect(-half, -half, half * 2, half * 2);
    bctx.strokeStyle = '#DC2626';
    bctx.lineWidth = 2.4;
    bctx.strokeRect(-half, -half, half * 2, half * 2);
    bctx.fillStyle = '#EF4444';
    bctx.fillRect(-5, -5, 10, 10);
  }

  // 4. Endfield AETHER Monolith Base Sprite (normalized radius = 72 on 200x200 canvas)
  const aether = document.createElement('canvas');
  aether.width = 200;
  aether.height = 200;
  const actx = aether.getContext('2d');
  if (actx) {
    actx.translate(100, 100);
    const r = 72;
    const s = r * 0.94;
    const cut = r * 0.34;

    actx.beginPath();
    actx.moveTo(-s + cut, -s);
    actx.lineTo(s - cut, -s);
    actx.lineTo(s, -s + cut);
    actx.lineTo(s, s - cut);
    actx.lineTo(s - cut, s);
    actx.lineTo(-s + cut, s);
    actx.lineTo(-s, s - cut);
    actx.lineTo(-s, -s + cut);
    actx.closePath();
    actx.fillStyle = 'rgba(8, 17, 36, 0.72)';
    actx.fill();
    actx.lineWidth = 2.4;
    actx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
    actx.stroke();

    const inner = r * 0.58;
    actx.beginPath();
    actx.moveTo(0, -s * 0.92);
    actx.lineTo(inner, -inner * 0.42);
    actx.lineTo(0, inner * 0.14);
    actx.lineTo(-inner, -inner * 0.42);
    actx.closePath();
    actx.fillStyle = 'rgba(56, 189, 248, 0.21)';
    actx.fill();

    actx.beginPath();
    actx.moveTo(-inner, -inner * 0.42);
    actx.lineTo(0, inner * 0.14);
    actx.lineTo(0, s * 0.88);
    actx.lineTo(-inner, inner * 0.46);
    actx.closePath();
    actx.fillStyle = 'rgba(15, 23, 42, 0.62)';
    actx.fill();

    actx.beginPath();
    actx.moveTo(inner, -inner * 0.42);
    actx.lineTo(inner, inner * 0.46);
    actx.lineTo(0, s * 0.88);
    actx.lineTo(0, inner * 0.14);
    actx.closePath();
    actx.fillStyle = 'rgba(37, 99, 235, 0.29)';
    actx.fill();

    actx.strokeStyle = 'rgba(186, 230, 253, 0.52)';
    actx.lineWidth = 1.4;
    actx.beginPath();
    actx.moveTo(0, -s * 0.92);
    actx.lineTo(inner, -inner * 0.42);
    actx.lineTo(inner, inner * 0.46);
    actx.lineTo(0, s * 0.88);
    actx.lineTo(-inner, inner * 0.46);
    actx.lineTo(-inner, -inner * 0.42);
    actx.closePath();
    actx.moveTo(-inner, -inner * 0.42);
    actx.lineTo(0, inner * 0.14);
    actx.lineTo(inner, -inner * 0.42);
    actx.moveTo(0, inner * 0.14);
    actx.lineTo(0, s * 0.88);
    actx.stroke();

    const b = s + 6;
    const tick = 10;
    actx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
    actx.lineWidth = 1.8;
    actx.beginPath();
    actx.moveTo(-b, -b + tick); actx.lineTo(-b, -b); actx.lineTo(-b + tick, -b);
    actx.moveTo(b - tick, -b); actx.lineTo(b, -b); actx.lineTo(b, -b + tick);
    actx.moveTo(-b, b - tick); actx.lineTo(-b, b); actx.lineTo(-b + tick, b);
    actx.moveTo(b - tick, b); actx.lineTo(b, b); actx.lineTo(b, b - tick);
    actx.stroke();
  }

  // 5. Pink Agar.io Mother-Cell Virus Sprite (normalized radius = 72 on 200x200 canvas)
  const mother = document.createElement('canvas');
  mother.width = 200;
  mother.height = 200;
  const mctx = mother.getContext('2d');
  if (mctx) {
    mctx.translate(100, 100);
    const r = 72;
    // Soft pink radial outer aura
    const aura = mctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.32);
    aura.addColorStop(0, 'rgba(236, 72, 153, 0.35)');
    aura.addColorStop(1, 'rgba(236, 72, 153, 0)');
    mctx.fillStyle = aura;
    mctx.beginPath();
    mctx.arc(0, 0, r * 1.32, 0, Math.PI * 2);
    mctx.fill();

    // Spiky Agar.io Mother Cell perimeter (24 sharp teeth)
    const spikes = 24;
    mctx.beginPath();
    for (let i = 0; i < spikes * 2; i += 1) {
      const angle = (i * Math.PI) / spikes;
      const rad = i % 2 === 0 ? r * 1.04 : r * 0.88;
      const px = Math.cos(angle) * rad;
      const py = Math.sin(angle) * rad;
      if (i === 0) mctx.moveTo(px, py);
      else mctx.lineTo(px, py);
    }
    mctx.closePath();
    const fillGrad = mctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r);
    fillGrad.addColorStop(0, 'rgba(244, 114, 182, 0.88)');
    fillGrad.addColorStop(0.65, 'rgba(219, 39, 119, 0.82)');
    fillGrad.addColorStop(1, 'rgba(157, 23, 77, 0.92)');
    mctx.fillStyle = fillGrad;
    mctx.fill();
    mctx.lineWidth = 3;
    mctx.strokeStyle = '#F9A8D4';
    mctx.stroke();

    // Inner mother-cell rings & spores
    mctx.strokeStyle = 'rgba(253, 242, 248, 0.45)';
    mctx.lineWidth = 2;
    mctx.beginPath();
    mctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
    mctx.stroke();

    mctx.fillStyle = 'rgba(253, 242, 248, 0.72)';
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3;
      mctx.beginPath();
      mctx.arc(Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36, 4.5, 0, Math.PI * 2);
      mctx.fill();
    }
  }

  const planets = createCartoonPlanetSprites();

  return { speed, slow, exp, blind, aether, mother, planets };
}

/**
 * Stamps the pre-baked Endfield AETHER monolith or Pink Mother-Cell virus sprite.
 */
function drawEndfieldAetherBlock(
  ctx: CanvasRenderingContext2D,
  sprites: PrebakedSprites,
  x: number,
  y: number,
  r: number,
  now: number,
  id: number,
  kind?: 'aether' | 'mother'
): void {
  const scale = r / 72;
  const drawSize = 200 * scale;
  if (kind === 'mother') {
    ctx.drawImage(sprites.mother, x - drawSize * 0.5, y - drawSize * 0.5, drawSize, drawSize);
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.004 + id * 1.3);
    const coreR = r * (0.17 + pulse * 0.05);
    ctx.fillStyle = '#FDF2F8';
    ctx.beginPath();
    ctx.arc(x, y, coreR, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  ctx.drawImage(sprites.aether, x - drawSize * 0.5, y - drawSize * 0.5, drawSize, drawSize);

  const pulse = 0.5 + 0.5 * Math.sin(now * 0.0024 + id * 1.1);
  const core = r * (0.14 + pulse * 0.03);
  ctx.fillStyle = '#FACC15';
  ctx.beginPath();
  ctx.moveTo(x, y - core * 1.35);
  ctx.lineTo(x + core, y);
  ctx.lineTo(x, y + core * 1.35);
  ctx.lineTo(x - core, y);
  ctx.closePath();
  ctx.fill();
}

export const RiftArenaCanvas: React.FC<RiftArenaCanvasProps> = ({
  selfId,
  initialSnapshot,
  onSubscribeStream,
  onSendInput,
  onSplit,
  onEject,
  onRespawn,
  onPing,
  onExit,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const blindMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Zero-React-render live simulation state updated directly at 30Hz from Socket.IO
  const liveSnapshotRef = useRef<RiftStateSnapshot | null>(initialSnapshot);
  const profilesMapRef = useRef<Map<string, RiftPlayerProfilePacket>>(new Map());
  const foodsMapRef = useRef<Map<number, RiftFoodPacket>>(new Map());
  const cachedLeaderboardRef = useRef<RiftLeaderboardEntry[]>(initialSnapshot?.leaderboard ?? []);
  const cachedRadarHazardsRef = useRef<Array<[number, number]>>(
    initialSnapshot?.radarHazards ?? []
  );

  const onSendInputRef = useRef(onSendInput);
  const onSplitRef = useRef(onSplit);
  const onEjectRef = useRef(onEject);
  const onRespawnRef = useRef(onRespawn);
  const onExitRef = useRef(onExit);
  onSendInputRef.current = onSendInput;
  onSplitRef.current = onSplit;
  onEjectRef.current = onEject;
  onRespawnRef.current = onRespawn;
  onExitRef.current = onExit;

  const avatarCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const smoothCellsRef = useRef<Map<number, SmoothCell>>(new Map());
  const seenEventIdsRef = useRef<Set<number>>(new Set());
  const shockwavesRef = useRef<ShockwaveFx[]>([]);
  const cameraRef = useRef({
    x: RIFT_ARENA_WIDTH / 2,
    y: RIFT_ARENA_HEIGHT / 2,
    zoom: 0.92,
    initialized: false,
  });
  const viewportSizeRef = useRef({ width: window.innerWidth, height: window.innerHeight });
  const userZoomTargetRef = useRef(1.0);
  const userZoomSmoothRef = useRef(1.0);
  const pointerScreenRef = useRef({ x: 0, y: 0, active: false });
  const lastInputSentRef = useRef({ at: 0, wx: NaN, wy: NaN, angle: NaN });
  const lastHudSyncAtRef = useRef(0);
  const lastSelfAliveRef = useRef<boolean>(true);
  const ejectIntervalRef = useRef<number | null>(null);
  const rttMsRef = useRef<number | null>(null);
  const spritesRef = useRef<PrebakedSprites | null>(null);
  const stars = useMemo(() => buildSparseStars(38), []);

  const [hud, setHud] = useState<HudViewState | null>(() =>
    initialSnapshot ? buildHudStateFromSnapshot(initialSnapshot, selfId) : null
  );
  const [netTelemetry, setNetTelemetry] = useState<{ rttMs: number; transport: string } | null>(
    null
  );
  const prevGameXpRef = useRef(0);
  const [xpFlashActive, setXpFlashActive] = useState(false);
  const [controlsFaded, setControlsFaded] = useState(false);

  const preloadPlayerAvatars = (players: Array<{ avatarId: string; customAvatarUrl?: string | null }>) => {
    const cache = avatarCacheRef.current;
    for (const p of players) {
      if (!p.customAvatarUrl && p.avatarId.startsWith('planet_')) continue;
      const { url, isCustom } = resolveRawAvatarUrl(p.avatarId, p.customAvatarUrl);
      if (!url || cache.has(url)) continue;
      const placeholder = new Image();
      placeholder.referrerPolicy = 'no-referrer';
      if (isCustom) {
        // Only request CORS for same-origin/data URLs; external OAuth photos (Google) render directly without CORS rejection
        if (url.startsWith('/') || url.startsWith('data:')) {
          placeholder.crossOrigin = 'anonymous';
        }
        placeholder.src = url;
        cache.set(url, placeholder);
        // Also ensure fallback character avatar is preloaded in case an external URL ever fails
        const fallback = resolveRawAvatarUrl(p.avatarId, null);
        if (fallback.url && !cache.has(fallback.url)) {
          const fbImg = new Image();
          fbImg.crossOrigin = 'anonymous';
          fbImg.src = getCachedTransparentSpriteUrl(fallback.url) ?? fallback.url;
          cache.set(fallback.url, fbImg);
        }
      } else {
        placeholder.crossOrigin = 'anonymous';
        const cachedCutout = getCachedTransparentSpriteUrl(url);
        placeholder.src = cachedCutout ?? url;
        cache.set(url, placeholder);
        if (!cachedCutout) {
          void getTransparentSpriteUrl(url).then((cutoutDataUrl) => {
            if (!cutoutDataUrl) return;
            const cutImg = new Image();
            cutImg.src = cutoutDataUrl;
            cache.set(url, cutImg);
          });
        }
      }
    }
  };

  const ingestEvents = (events?: RiftVisualEvent[]) => {
    if (!events || events.length === 0) return;
    const now = performance.now();
    for (const ev of events) {
      if (seenEventIdsRef.current.has(ev.id)) continue;
      seenEventIdsRef.current.add(ev.id);
      if (seenEventIdsRef.current.size > 160) {
        const first = seenEventIdsRef.current.values().next().value;
        if (first !== undefined) seenEventIdsRef.current.delete(first);
      }
      shockwavesRef.current.push({
        kind: ev.kind,
        x: ev.x,
        y: ev.y,
        r: ev.r,
        bornAt: now,
        durationMs: ev.kind === 'aether-half-split' || ev.kind === 'item-exp' ? 600 : 440,
      });
    }
  };

  const syncServerCellTargets = (players: RiftPlayerPacket[]) => {
    const now = performance.now();
    const smoothMap = smoothCellsRef.current;
    const aliveIds = new Set<number>();

    for (const p of players) {
      for (const c of p.cells) {
        aliveIds.add(c.id);
        const existing = smoothMap.get(c.id);
        if (!existing) {
          smoothMap.set(c.id, {
            id: c.id,
            ownerId: p.id,
            x: c.x,
            y: c.y,
            r: c.r,
            tx: c.x,
            ty: c.y,
            tr: c.r,
            vx: 0,
            vy: 0,
            lastServerAt: now,
            m: c.m,
            rm: c.rm,
          });
        } else {
          const dt = Math.max(16, Math.min(140, now - existing.lastServerAt));
          const nextVx = (c.x - existing.tx) / dt;
          const nextVy = (c.y - existing.ty) / dt;
          // Smooth remote velocity estimate to avoid spike overshoot on split/teleport
          if (Math.hypot(c.x - existing.tx, c.y - existing.ty) < 280) {
            existing.vx = existing.vx * 0.45 + nextVx * 0.55;
            existing.vy = existing.vy * 0.45 + nextVy * 0.55;
          } else {
            existing.vx = 0;
            existing.vy = 0;
          }
          existing.tx = c.x;
          existing.ty = c.y;
          existing.tr = c.r;
          existing.lastServerAt = now;
          existing.m = c.m;
          existing.rm = c.rm;
        }
      }
    }

    for (const id of Array.from(smoothMap.keys())) {
      if (!aliveIds.has(id)) smoothMap.delete(id);
    }
  };

  const maybeSyncHud = (snap: RiftStateSnapshot, force = false) => {
    const now = performance.now();
    const selfP = snap.players.find((p) => p.id === selfId);
    const selfAlive = selfP ? selfP.alive : true;
    const lifeChanged = selfAlive !== lastSelfAliveRef.current;
    lastSelfAliveRef.current = selfAlive;

    if (force || lifeChanged || now - lastHudSyncAtRef.current >= 165) {
      lastHudSyncAtRef.current = now;
      setHud(buildHudStateFromSnapshot(snap, selfId));
    }
  };

  // Seed initial snapshot once on mount / keyframe change
  useEffect(() => {
    if (!initialSnapshot) return;
    liveSnapshotRef.current = initialSnapshot;
    const profMap = profilesMapRef.current;
    profMap.clear();
    for (const p of initialSnapshot.players) {
      profMap.set(p.id, {
        id: p.id,
        name: p.name,
        avatarId: p.avatarId,
        customAvatarUrl: p.customAvatarUrl ?? null,
        color: p.color,
        isBot: p.isBot,
        isNotri: p.isNotri,
        isNotriPro: p.isNotriPro,
        notriStyle: p.notriStyle,
        eatenByName: p.eatenByName ?? null,
      });
    }
    const foodMap = foodsMapRef.current;
    foodMap.clear();
    for (const f of initialSnapshot.foods) {
      foodMap.set(f.id, f);
    }
    cachedLeaderboardRef.current = initialSnapshot.leaderboard;
    cachedRadarHazardsRef.current =
      initialSnapshot.radarHazards ?? initialSnapshot.hazards.map((h) => [h.x, h.y]);
    preloadPlayerAvatars(initialSnapshot.players);
    syncServerCellTargets(initialSnapshot.players);
    ingestEvents(initialSnapshot.events);
    maybeSyncHud(initialSnapshot, true);
  }, [initialSnapshot, selfId]);

  // Direct Socket-to-Canvas 30Hz subscription (ZERO React re-renders in App.tsx!)
  useEffect(() => {
    return onSubscribeStream({
      onFull: (snap) => {
        liveSnapshotRef.current = snap;
        const profMap = profilesMapRef.current;
        profMap.clear();
        for (const p of snap.players) {
          profMap.set(p.id, {
            id: p.id,
            name: p.name,
            avatarId: p.avatarId,
            customAvatarUrl: p.customAvatarUrl ?? null,
            color: p.color,
            isBot: p.isBot,
            isNotri: p.isNotri,
            isNotriPro: p.isNotriPro,
            notriStyle: p.notriStyle,
            eatenByName: p.eatenByName ?? null,
          });
        }
        const foodMap = foodsMapRef.current;
        foodMap.clear();
        for (const f of snap.foods) {
          foodMap.set(f.id, f);
        }
        cachedLeaderboardRef.current = snap.leaderboard;
        cachedRadarHazardsRef.current =
          snap.radarHazards ?? snap.hazards.map((h) => [h.x, h.y]);
        preloadPlayerAvatars(snap.players);
        syncServerCellTargets(snap.players);
        ingestEvents(snap.events);
        maybeSyncHud(snap, false);
      },
      onDelta: (delta) => {
        const profMap = profilesMapRef.current;
        if (delta.pr) {
          for (const pr of delta.pr) {
            profMap.set(pr.id, pr);
          }
          preloadPlayerAvatars(delta.pr);
        }
        if (delta.pl) {
          for (const leftId of delta.pl) {
            profMap.delete(leftId);
          }
        }

        const foodMap = foodsMapRef.current;
        if (delta.ff === 1) {
          foodMap.clear();
        }
        if (delta.fr) {
          for (const rid of delta.fr) {
            foodMap.delete(rid);
          }
        }
        if (delta.fa) {
          for (const [id, x, y, r, c, code] of delta.fa) {
            const k = riftFoodCodeToKind(code);
            foodMap.set(id, k ? { id, x, y, r, c, k } : { id, x, y, r, c });
          }
        }

        if (delta.lb) cachedLeaderboardRef.current = delta.lb;
        if (delta.rh) cachedRadarHazardsRef.current = delta.rh;

        const players: RiftPlayerPacket[] = new Array(delta.p.length);
        for (let i = 0; i < delta.p.length; i += 1) {
          const [id, aliveNum, totalMass, peakMass, gameXp, speedBoostMs, blindMs, slowMs, flat] =
            delta.p[i];
          const prof = profMap.get(id);
          const { tier, progress } = computeClientGameTier(gameXp);
          const cells = [];
          for (let j = 0; j + 5 < flat.length; j += 6) {
            cells.push({
              id: flat[j],
              x: flat[j + 1],
              y: flat[j + 2],
              r: flat[j + 3],
              m: flat[j + 4],
              rm: (flat[j + 5] ? 1 : 0) as 0 | 1,
            });
          }
          players[i] = {
            id,
            name: prof?.name ?? 'Explorer',
            avatarId: prof?.avatarId ?? 'miku',
            customAvatarUrl: prof?.customAvatarUrl ?? null,
            color: prof?.color ?? '#2563EB',
            isBot: prof?.isBot,
            isNotri: prof?.isNotri,
            isNotriPro: prof?.isNotriPro,
            notriStyle: prof?.notriStyle,
            alive: aliveNum === 1,
            totalMass,
            peakMass,
            gameXp,
            gameTier: tier,
            gameTierProgress: progress,
            speedBoostMs: speedBoostMs > 0 ? speedBoostMs : undefined,
            blindMs: blindMs > 0 ? blindMs : undefined,
            slowMs: slowMs > 0 ? slowMs : undefined,
            eatenByName: prof?.eatenByName ?? null,
            cells,
          };
        }

        const prevSnap = liveSnapshotRef.current;
        const nextSnap: RiftStateSnapshot = {
          t: delta.t,
          width: prevSnap?.width ?? RIFT_ARENA_WIDTH,
          height: prevSnap?.height ?? RIFT_ARENA_HEIGHT,
          humanCount: delta.hc,
          players,
          foods: [], // Render loop reads `foodsMapRef.current` directly — zero 30Hz array allocations!
          hazards: delta.h
            ? delta.h.map(([id, x, y, r, kindCode]) => {
                const k = riftHazardCodeToKind(kindCode);
                return k === 'mother' ? { id, x, y, r, k } : { id, x, y, r };
              })
            : prevSnap?.hazards ?? [],
          ejected: delta.e
            ? delta.e.map(([id, x, y, r, c]) => ({ id, x, y, r, c }))
            : [],
          radarHazards: cachedRadarHazardsRef.current,
          leaderboard: cachedLeaderboardRef.current,
          events: delta.ev ?? [],
        };

        liveSnapshotRef.current = nextSnap;
        syncServerCellTargets(players);
        ingestEvents(delta.ev);
        maybeSyncHud(nextSnap, false);
      },
    });
  }, [onSubscribeStream, selfId]);

  // Live RTT latency probe: immediate + fast 320ms direct-WS upgrade calibration + every 3s
  useEffect(() => {
    let active = true;
    const runProbe = async () => {
      const res = await onPing();
      if (!active || !res) return;
      rttMsRef.current = res.rttMs;
      setNetTelemetry(res);
    };
    void runProbe();
    const fastCalibrateTimer = window.setTimeout(() => {
      void runProbe();
    }, 320);
    const timer = window.setInterval(() => {
      void runProbe();
    }, 3000);
    return () => {
      active = false;
      window.clearTimeout(fastCalibrateTimer);
      window.clearInterval(timer);
    };
  }, [onPing]);

  useEffect(() => {
    const timer = window.setTimeout(() => setControlsFaded(true), 9000);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const xp = hud?.gameXp ?? 0;
    if (xp > prevGameXpRef.current) {
      setXpFlashActive(true);
      const t = window.setTimeout(() => setXpFlashActive(false), 2000);
      prevGameXpRef.current = xp;
      return () => window.clearTimeout(t);
    }
    prevGameXpRef.current = xp;
  }, [hud?.gameXp]);

  const computeLivePointerWorld = (): [number, number] | undefined => {
    if (!pointerScreenRef.current.active) return undefined;
    const cam = cameraRef.current;
    const { width, height } = viewportSizeRef.current;
    const wx = cam.x + (pointerScreenRef.current.x - width / 2) / cam.zoom;
    const wy = cam.y + (pointerScreenRef.current.y - height / 2) / cam.zoom;
    return [wx, wy];
  };

  const emitOptimisticActionRing = (kind: 'split' | 'item-speed') => {
    const now = performance.now();
    for (const sc of smoothCellsRef.current.values()) {
      if (sc.ownerId === selfId && sc.r >= 58) {
        shockwavesRef.current.push({
          kind,
          x: sc.x,
          y: sc.y,
          r: sc.r * 0.72,
          bornAt: now,
          durationMs: 220,
        });
        break;
      }
    }
  };

  // Keyboard shortcuts (Space = Split w/ live aim, W = Eject w/ live aim, Enter = Retry when dead, Esc = Exit)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          const aim = computeLivePointerWorld();
          emitOptimisticActionRing('split');
          onSplitRef.current(aim?.[0], aim?.[1]);
        }
      } else if (e.code === 'KeyW') {
        e.preventDefault();
        if (!e.repeat) {
          const aim = computeLivePointerWorld();
          emitOptimisticActionRing('item-speed');
          onEjectRef.current(aim?.[0], aim?.[1]);
          if (ejectIntervalRef.current !== null) {
            window.clearInterval(ejectIntervalRef.current);
          }
          ejectIntervalRef.current = window.setInterval(() => {
            const liveAim = computeLivePointerWorld();
            onEjectRef.current(liveAim?.[0], liveAim?.[1]);
          }, 125);
        }
      } else if (e.code === 'Enter') {
        if (!lastSelfAliveRef.current) {
          e.preventDefault();
          onRespawnRef.current();
        }
      } else if (e.code === 'Escape') {
        e.preventDefault();
        onExitRef.current();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyW' && ejectIntervalRef.current !== null) {
        window.clearInterval(ejectIntervalRef.current);
        ejectIntervalRef.current = null;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      if (ejectIntervalRef.current !== null) {
        window.clearInterval(ejectIntervalRef.current);
        ejectIntervalRef.current = null;
      }
    };
  }, []);

  // Main 60-144fps Optimized Render + Client-Side Steering Prediction Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    if (!blindMaskCanvasRef.current) {
      blindMaskCanvasRef.current = document.createElement('canvas');
    }
    if (!spritesRef.current) {
      spritesRef.current = createPrebakedSprites();
    }
    const sprites = spritesRef.current;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(1.5, window.devicePixelRatio || 1);
    let cachedSkyGrad: CanvasGradient | null = null;
    let prevFrameNow = performance.now();

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      viewportSizeRef.current = { width, height };
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      if (blindMaskCanvasRef.current) {
        blindMaskCanvasRef.current.width = Math.max(1, Math.round(width * 0.5));
        blindMaskCanvasRef.current.height = Math.max(1, Math.round(height * 0.5));
      }

      const g = ctx.createLinearGradient(0, 0, width * 0.3, height);
      g.addColorStop(0, '#020617');
      g.addColorStop(0.55, '#07132B');
      g.addColorStop(1, '#0A1936');
      cachedSkyGrad = g;
    };
    resize();
    window.addEventListener('resize', resize);

    const drawPlayerCell = (
      cell: SmoothCell,
      player: RiftPlayerPacket,
      avatarCache: Map<string, HTMLImageElement>
    ) => {
      const isSelf = player.id === selfId;
      const hasSpeedBoost = Boolean(player.speedBoostMs && player.speedBoostMs > 0);
      const hasSlowDebuff = Boolean(player.slowMs && player.slowMs > 0);
      const ringColor = hasSpeedBoost
        ? '#FACC15'
        : hasSlowDebuff
        ? '#C084FC'
        : isSelf
        ? '#38BDF8'
        : player.color || '#60A5FA';

      ctx.save();
      ctx.translate(cell.x, cell.y);

      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, cell.r, 0, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = isSelf ? '#0F2246' : '#0F172A';
      ctx.fill();
      ctx.clip();

      const planetSprite =
        !player.customAvatarUrl && player.avatarId.startsWith('planet_')
          ? sprites.planets[player.avatarId]
          : undefined;

      if (planetSprite) {
        ctx.drawImage(planetSprite, -cell.r, -cell.r, cell.r * 2, cell.r * 2);
      } else {
        const { url, isCustom } = resolveRawAvatarUrl(player.avatarId, player.customAvatarUrl);
        let img = avatarCache.get(url);
        let drawAsCustom = isCustom;
        // If a human's custom avatar URL hasn't finished or failed, cleanly fall back to their character avatar
        if (isCustom && (!img || !img.complete || img.naturalWidth <= 0)) {
          const fallback = resolveRawAvatarUrl(player.avatarId, null);
          const fbImg = avatarCache.get(fallback.url);
          if (fbImg && fbImg.complete && fbImg.naturalWidth > 0) {
            img = fbImg;
            drawAsCustom = false;
          }
        }
        if (img && img.complete && img.naturalWidth > 0) {
          if (drawAsCustom) {
            const imgAspect = img.naturalWidth / img.naturalHeight;
            let drawW = cell.r * 2;
            let drawH = cell.r * 2;
            if (imgAspect > 1) drawW = drawH * imgAspect;
            else drawH = drawW / imgAspect;
            ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
          } else {
            const scale = (cell.r * 1.82) / Math.max(img.naturalWidth, img.naturalHeight);
            const drawW = img.naturalWidth * scale;
            const drawH = img.naturalHeight * scale;
            ctx.drawImage(img, -drawW / 2, -drawH / 2 + cell.r * 0.04, drawW, drawH);
          }
        }
      }
      ctx.restore();

      // Single crisp static border (no rotating dashed yellow ring)
      ctx.beginPath();
      ctx.arc(0, 0, cell.r, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(2.5, Math.min(5.5, cell.r * 0.05));
      ctx.strokeStyle = ringColor;
      ctx.stroke();

      const fontSize = Math.max(11, Math.min(22, Math.round(cell.r * 0.24)));
      ctx.font = `700 ${fontSize}px "Space Grotesk", "Inter", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const labelY = cell.r + 7;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.88)';
      ctx.strokeText(player.name, 0, labelY);
      ctx.fillStyle = isSelf ? '#F8FAFC' : '#CBD5E1';
      ctx.fillText(player.name, 0, labelY);

      if (cell.r >= 32) {
        const massSize = Math.max(10, Math.round(fontSize * 0.72));
        ctx.font = `700 ${massSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.strokeText(String(cell.m), 0, labelY + fontSize + 2);
        ctx.fillStyle = isSelf ? '#38BDF8' : '#94A3B8';
        ctx.fillText(String(cell.m), 0, labelY + fontSize + 2);
      }

      ctx.restore();
    };

    const renderFrame = (now: number) => {
      const dtMs = Math.max(4, Math.min(48, now - prevFrameNow));
      prevFrameNow = now;

      const snap = liveSnapshotRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Cached Deep Blue-Black Starry Gradient Sky
      ctx.fillStyle = cachedSkyGrad || '#040B1A';
      ctx.fillRect(0, 0, width, height);

      const cam = cameraRef.current;
      const dtNorm = 1 - Math.exp(-dtMs / 44);
      userZoomSmoothRef.current += (userZoomTargetRef.current - userZoomSmoothRef.current) * Math.min(1, dtNorm * 0.6);

      // Compute current world pointer for both client-side prediction & 30Hz volatile input
      const pointerActive = pointerScreenRef.current.active;
      const liveAimX = cam.x + (pointerScreenRef.current.x - width / 2) / cam.zoom;
      const liveAimY = cam.y + (pointerScreenRef.current.y - height / 2) / cam.zoom;

      // 2. Client-Side Steering Prediction (Self) + Velocity Extrapolation (Remote)
      const smoothMap = smoothCellsRef.current;
      let selfLive: RiftPlayerPacket | null = null;
      const selfSmoothCells: SmoothCell[] = [];

      if (snap) {
        const arenaW = snap.width;
        const arenaH = snap.height;

        for (const p of snap.players) {
          if (p.id === selfId) selfLive = p;
          const isSelf = p.id === selfId;
          let speedMult = p.speedBoostMs && p.speedBoostMs > 0 ? 1.65 : 1.0;
          if (p.slowMs && p.slowMs > 0) speedMult *= 0.5;

          for (const c of p.cells) {
            let sc = smoothMap.get(c.id);
            if (!sc) {
              sc = {
                id: c.id,
                ownerId: p.id,
                x: c.x,
                y: c.y,
                r: c.r,
                tx: c.x,
                ty: c.y,
                tr: c.r,
                vx: 0,
                vy: 0,
                lastServerAt: now,
                m: c.m,
                rm: c.rm,
              };
              smoothMap.set(c.id, sc);
            }

            if (isSelf && p.alive) {
              // Step A: Local steering prediction using EXACT server speed formula (0ms perceived turn lag!)
              if (pointerActive) {
                const pdx = liveAimX - sc.x;
                const pdy = liveAimY - sc.y;
                const pdist = Math.hypot(pdx, pdy);
                if (pdist > 1) {
                  const localSpeed = 2.2 * Math.pow(Math.max(10, sc.r), -0.439) * dtMs * speedMult;
                  const stepFrac = Math.min(pdist, localSpeed) / pdist;
                  sc.x += pdx * stepFrac;
                  sc.y += pdy * stepFrac;
                }
              }
              // Step B: Adaptive RTT-calibrated authoritative reconciliation (compensates cleanly up to ~120ms ping!)
              const rtt = rttMsRef.current ?? 35;
              const leadMs = Math.min(95, Math.max(10, rtt * 0.48));
              const leadX = sc.tx + sc.vx * leadMs;
              const leadY = sc.ty + sc.vy * leadMs;
              const err = Math.hypot(leadX - sc.x, leadY - sc.y);
              const pull = err > 190 ? 0.66 : err > 65 ? 0.32 : 0.14;
              sc.x += (leadX - sc.x) * Math.min(1, pull * (dtMs / 16.67));
              sc.y += (leadY - sc.y) * Math.min(1, pull * (dtMs / 16.67));
              sc.r += (sc.tr - sc.r) * Math.min(1, dtNorm * 0.85);
            } else {
              // Remote players & bots: bounded velocity extrapolation + smooth catch-up
              const ageMs = Math.min(72, Math.max(0, now - sc.lastServerAt));
              const predX = sc.tx + sc.vx * ageMs;
              const predY = sc.ty + sc.vy * ageMs;
              sc.x += (predX - sc.x) * Math.min(1, dtNorm * 1.15);
              sc.y += (predY - sc.y) * Math.min(1, dtNorm * 1.15);
              sc.r += (sc.tr - sc.r) * Math.min(1, dtNorm * 0.85);
            }

            const halfR = sc.r * 0.5;
            sc.x = Math.max(halfR, Math.min(arenaW - halfR, sc.x));
            sc.y = Math.max(halfR, Math.min(arenaH - halfR, sc.y));
            sc.m = c.m;
            sc.rm = c.rm;

            if (isSelf && p.alive) {
              selfSmoothCells.push(sc);
            }
          }
        }

        if (selfLive && selfLive.alive && selfSmoothCells.length > 0) {
          let sumX = 0;
          let sumY = 0;
          let totalW = 0;
          let sumR = 0;
          let minX = Infinity;
          let maxX = -Infinity;
          let minY = Infinity;
          let maxY = -Infinity;

          for (const sc of selfSmoothCells) {
            const w = Math.max(1, sc.r * sc.r);
            sumX += sc.x * w;
            sumY += sc.y * w;
            totalW += w;
            sumR += sc.r;
            if (sc.x - sc.r < minX) minX = sc.x - sc.r;
            if (sc.x + sc.r > maxX) maxX = sc.x + sc.r;
            if (sc.y - sc.r < minY) minY = sc.y - sc.r;
            if (sc.y + sc.r > maxY) maxY = sc.y + sc.r;
          }

          const targetX = sumX / totalW;
          const targetY = sumY / totalW;
          const spread = Math.max(maxX - minX, maxY - minY);
          const baseScale = Math.min(width / 1280, height / 760);
          const rawZoom = Math.pow(Math.min(60 / Math.max(38, sumR), 1), 0.42);
          const spreadZoom = spread > 280 ? Math.min(1, 520 / (spread + 180)) : 1;
          const autoZoom = Math.min(rawZoom, spreadZoom) * Math.max(0.78, baseScale);
          const targetZoom = Math.max(0.28, Math.min(1.45, autoZoom * userZoomSmoothRef.current));

          if (!cam.initialized) {
            cam.x = targetX;
            cam.y = targetY;
            cam.zoom = targetZoom;
            cam.initialized = true;
          } else {
            const camAlpha = 1 - Math.exp(-dtMs / 85);
            cam.x += (targetX - cam.x) * camAlpha;
            cam.y += (targetY - cam.y) * camAlpha;
            cam.zoom += (targetZoom - cam.zoom) * (1 - Math.exp(-dtMs / 160));
          }
        }
      }

      // Keepalive input dispatch inside RAF (primary dispatch fires immediately on pointermove @ 12–22ms!)
      if (pointerActive && now - lastInputSentRef.current.at >= 110) {
        const wx = cam.x + (pointerScreenRef.current.x - width / 2) / cam.zoom;
        const wy = cam.y + (pointerScreenRef.current.y - height / 2) / cam.zoom;
        const angle = Math.atan2(wy - cam.y, wx - cam.x);
        lastInputSentRef.current = { at: now, wx, wy, angle };
        onSendInputRef.current(wx, wy);
      }

      // 3. Sparse Lightweight Stars (38 dots)
      for (let i = 0; i < stars.length; i += 1) {
        const st = stars[i];
        const sx = (((st.x * width - cam.x * st.depth) % width) + width) % width;
        const sy = (((st.y * height - cam.y * st.depth) % height) + height) % height;
        ctx.globalAlpha = st.alpha;
        ctx.fillStyle = st.tint;
        ctx.fillRect(sx, sy, st.size, st.size);
      }
      ctx.globalAlpha = 1;

      if (!snap) {
        rafId = window.requestAnimationFrame(renderFrame);
        return;
      }

      // Enter world-space transform
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);

      const viewHalfW = width / 2 / cam.zoom + 160;
      const viewHalfH = height / 2 / cam.zoom + 160;
      const minVisX = Math.max(0, Math.floor((cam.x - viewHalfW) / 100) * 100);
      const maxVisX = Math.min(snap.width, Math.ceil((cam.x + viewHalfW) / 100) * 100);
      const minVisY = Math.max(0, Math.floor((cam.y - viewHalfH) / 100) * 100);
      const maxVisY = Math.min(snap.height, Math.ceil((cam.y + viewHalfH) / 100) * 100);

      // 4. Clean Batched Technical Cosmic Grid
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
      ctx.beginPath();
      for (let gx = minVisX; gx <= maxVisX; gx += 100) {
        if (gx % 500 === 0) continue;
        ctx.moveTo(gx, Math.max(0, cam.y - viewHalfH));
        ctx.lineTo(gx, Math.min(snap.height, cam.y + viewHalfH));
      }
      for (let gy = minVisY; gy <= maxVisY; gy += 100) {
        if (gy % 500 === 0) continue;
        ctx.moveTo(Math.max(0, cam.x - viewHalfW), gy);
        ctx.lineTo(Math.min(snap.width, cam.x + viewHalfW), gy);
      }
      ctx.stroke();

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.13)';
      ctx.beginPath();
      for (let gx = minVisX; gx <= maxVisX; gx += 100) {
        if (gx % 500 !== 0) continue;
        ctx.moveTo(gx, Math.max(0, cam.y - viewHalfH));
        ctx.lineTo(gx, Math.min(snap.height, cam.y + viewHalfH));
      }
      for (let gy = minVisY; gy <= maxVisY; gy += 100) {
        if (gy % 500 !== 0) continue;
        ctx.moveTo(Math.max(0, cam.x - viewHalfW), gy);
        ctx.lineTo(Math.min(snap.width, cam.x + viewHalfW), gy);
      }
      ctx.stroke();

      // Arena 10,000 × 20,000 Endfield Perimeter
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
      ctx.lineWidth = 6;
      ctx.strokeRect(0, 0, snap.width, snap.height);

      // 5. Square Food Shards & Pre-baked Special Item Sprites (direct Map iteration — zero 30Hz allocations!)
      for (const f of foodsMapRef.current.values()) {
        if (
          f.x < cam.x - viewHalfW ||
          f.x > cam.x + viewHalfW ||
          f.y < cam.y - viewHalfH ||
          f.y > cam.y + viewHalfH
        ) {
          continue;
        }

        if (!f.k) {
          const half = f.r * 0.88;
          ctx.fillStyle = FOOD_PALETTE[f.c % FOOD_PALETTE.length];
          ctx.fillRect(f.x - half, f.y - half, half * 2, half * 2);
        } else if (f.k === 'speed') {
          ctx.drawImage(sprites.speed, f.x - 56, f.y - 56);
        } else if (f.k === 'slow') {
          ctx.drawImage(sprites.slow, f.x - 56, f.y - 56);
        } else if (f.k === 'exp') {
          ctx.drawImage(sprites.exp, f.x - 38, f.y - 38);
        } else if (f.k === 'blind') {
          ctx.drawImage(sprites.blind, f.x - 36, f.y - 36);
        }
      }

      // 6. Ejected Mass Shards (W key)
      for (const ej of snap.ejected) {
        const half = ej.r * 0.82;
        ctx.fillStyle = ej.c || '#38BDF8';
        ctx.fillRect(ej.x - half, ej.y - half, half * 2, half * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(ej.x - half, ej.y - half, half * 2, half * 2);
      }

      // 7. Layer cells: SMALL (under AETHER for stealth hiding) -> AETHER -> LARGE
      const hideThreshold = RIFT_HAZARD_MIN_RADIUS * RIFT_HAZARD_TRIGGER_RATIO;
      const smallCells: Array<{ cell: SmoothCell; player: RiftPlayerPacket }> = [];
      const largeCells: Array<{ cell: SmoothCell; player: RiftPlayerPacket }> = [];

      for (const p of snap.players) {
        if (!p.alive) continue;
        for (const c of p.cells) {
          const sc = smoothMap.get(c.id);
          if (!sc) continue;
          if (
            sc.x < cam.x - viewHalfW - sc.r ||
            sc.x > cam.x + viewHalfW + sc.r ||
            sc.y < cam.y - viewHalfH - sc.r ||
            sc.y > cam.y + viewHalfH + sc.r
          ) {
            continue;
          }
          if (sc.r < hideThreshold) {
            smallCells.push({ cell: sc, player: p });
          } else {
            largeCells.push({ cell: sc, player: p });
          }
        }
      }
      smallCells.sort((a, b) => a.cell.r - b.cell.r);
      largeCells.sort((a, b) => a.cell.r - b.cell.r);

      const avatarCache = avatarCacheRef.current;

      for (const item of smallCells) {
        drawPlayerCell(item.cell, item.player, avatarCache);
      }

      for (const hz of snap.hazards) {
        if (
          hz.x < cam.x - viewHalfW - hz.r ||
          hz.x > cam.x + viewHalfW + hz.r ||
          hz.y < cam.y - viewHalfH - hz.r ||
          hz.y > cam.y + viewHalfH + hz.r
        ) {
          continue;
        }
        drawEndfieldAetherBlock(ctx, sprites, hz.x, hz.y, hz.r, now, hz.id, hz.k);
      }

      for (const item of largeCells) {
        drawPlayerCell(item.cell, item.player, avatarCache);
      }

      // 8. Visual Shockwaves
      shockwavesRef.current = shockwavesRef.current.filter((fx) => {
        const age = now - fx.bornAt;
        if (age >= fx.durationMs) return false;
        const p = age / fx.durationMs;
        const ease = 1 - Math.pow(1 - p, 2.3);
        const radius = fx.r * (0.85 + ease * 1.7);
        ctx.save();
        ctx.translate(fx.x, fx.y);
        ctx.globalAlpha = (1 - p) * 0.85;
        ctx.lineWidth = Math.max(1.5, (1 - p) * 4.5);
        ctx.strokeStyle =
          fx.kind === 'item-exp' || fx.kind === 'item-speed'
            ? '#FACC15'
            : fx.kind === 'item-slow'
            ? '#C084FC'
            : fx.kind === 'virus-pop' || fx.kind === 'aether-half-split' || fx.kind === 'item-blind'
            ? '#EF4444'
            : '#38BDF8';
        if (fx.kind === 'virus-pop' || fx.kind === 'aether-half-split' || fx.kind === 'item-exp') {
          ctx.strokeRect(-radius, -radius, radius * 2, radius * 2);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, radius, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
        return true;
      });

      ctx.restore();

      // 9. Dark-Crimson Limited-Vision Fog Overlay when affected by 0.5% Blindness Item
      const blindMs = selfLive?.blindMs ?? 0;
      if (blindMs > 0 && selfSmoothCells.length > 0 && blindMaskCanvasRef.current) {
        const maskCanvas = blindMaskCanvasRef.current;
        const mctx = maskCanvas.getContext('2d');
        if (mctx) {
          const mw = maskCanvas.width;
          const mh = maskCanvas.height;
          const scaleX = mw / width;
          const scaleY = mh / height;
          const fadeOut = blindMs < 900 ? blindMs / 900 : 1;

          mctx.globalCompositeOperation = 'source-over';
          mctx.clearRect(0, 0, mw, mh);
          mctx.fillStyle = `rgba(28, 3, 7, ${(0.975 * fadeOut).toFixed(3)})`;
          mctx.fillRect(0, 0, mw, mh);

          mctx.globalCompositeOperation = 'destination-out';
          for (const sc of selfSmoothCells) {
            const sx = (width / 2 + (sc.x - cam.x) * cam.zoom) * scaleX;
            const sy = (height / 2 + (sc.y - cam.y) * cam.zoom) * scaleY;
            const rimScreenR = sc.r * cam.zoom * scaleX;
            const innerClear = rimScreenR + 55 * cam.zoom * scaleX;
            const outerEdge = rimScreenR + 150 * cam.zoom * scaleX;
            const hole = mctx.createRadialGradient(
              sx,
              sy,
              Math.max(4, innerClear),
              sx,
              sy,
              Math.max(12, outerEdge)
            );
            hole.addColorStop(0, 'rgba(0, 0, 0, 1)');
            hole.addColorStop(0.55, 'rgba(0, 0, 0, 0.72)');
            hole.addColorStop(1, 'rgba(0, 0, 0, 0)');
            mctx.fillStyle = hole;
            mctx.beginPath();
            mctx.arc(sx, sy, Math.max(12, outerEdge), 0, Math.PI * 2);
            mctx.fill();
          }

          mctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(maskCanvas, 0, 0, width, height);
        }
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(rafId);
    };
  }, [selfId, stars]);

  const dispatchPointerImmediate = (clientX: number, clientY: number) => {
    pointerScreenRef.current = { x: clientX, y: clientY, active: true };
    const now = performance.now();
    const cam = cameraRef.current;
    const { width, height } = viewportSizeRef.current;
    const wx = cam.x + (clientX - width / 2) / cam.zoom;
    const wy = cam.y + (clientY - height / 2) / cam.zoom;
    const angle = Math.atan2(wy - cam.y, wx - cam.x);

    // Sharp-turn burst (>12° juke): tighten throttle from 22ms down to 12ms for instant dodges!
    const prevAngle = lastInputSentRef.current.angle;
    let sharpTurn = false;
    if (!Number.isNaN(prevAngle)) {
      let diff = Math.abs(angle - prevAngle);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      sharpTurn = diff > 0.21;
    }
    const minInterval = sharpTurn ? 12 : 22;
    if (now - lastInputSentRef.current.at < minInterval) return;

    if (
      !sharpTurn &&
      !Number.isNaN(lastInputSentRef.current.wx) &&
      Math.abs(wx - lastInputSentRef.current.wx) < 2 &&
      Math.abs(wy - lastInputSentRef.current.wy) < 2
    ) {
      return;
    }
    lastInputSentRef.current = { at: now, wx, wy, angle };
    onSendInputRef.current(wx, wy);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dispatchPointerImmediate(e.clientX, e.clientY);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dispatchPointerImmediate(e.clientX, e.clientY);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    userZoomTargetRef.current = Math.max(
      USER_ZOOM_MIN,
      Math.min(USER_ZOOM_MAX, Number((userZoomTargetRef.current + delta).toFixed(3)))
    );
  };

  const selfDead = Boolean(hud && hud.hasSelf && !hud.selfAlive);
  const totalMass = hud?.totalMass ?? 0;
  const cellCount = hud?.cellCount ?? 0;
  const gameTier = hud?.gameTier ?? 1;
  const gameTierProgress = hud?.gameTierProgress ?? 0;
  const speedBoostSec = hud?.speedBoostSec ?? 0;
  const blindSec = hud?.blindSec ?? 0;

  const pingColorClass =
    !netTelemetry
      ? 'text-slate-400'
      : netTelemetry.rttMs <= 65
      ? 'text-emerald-400'
      : netTelemetry.rttMs <= 140
      ? 'text-[#FACC15]'
      : 'text-red-400';

  const pingDotClass =
    !netTelemetry
      ? 'bg-slate-400'
      : netTelemetry.rttMs <= 65
      ? 'bg-emerald-400'
      : netTelemetry.rttMs <= 140
      ? 'bg-[#FACC15]'
      : 'bg-red-500';

  return (
    <div
      data-testid="rift-arena-overlay"
      className="fixed inset-0 z-[72] bg-[#020617] overflow-hidden select-none touch-none"
    >
      <canvas
        ref={canvasRef}
        data-testid="rift-arena-canvas"
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onWheel={handleWheel}
        className="block w-full h-full cursor-crosshair"
      />

      {/* Top-Left Minimal Endfield Telemetry + Live Ping + 1:2 Tactical Radar */}
      <div className="pointer-events-none fixed top-3.5 left-3.5 z-20 flex flex-col gap-2">
        <div className="flex items-center gap-2 bg-[#071124]/82 border border-blue-400/25 backdrop-blur-sm px-2.5 py-1.5 text-white shadow-lg">
          <span className="h-2.5 w-2.5 rotate-45 bg-[#EF4444] shrink-0" />
          <div className="flex items-center gap-1.5 font-mono-tech text-xs font-bold tabular-nums text-[#38BDF8]">
            <Users className="h-3.5 w-3.5 text-blue-300" />
            <span>{hud?.humanCount ?? 1}</span>
          </div>
          <span className="h-3.5 w-px bg-blue-300/20" />
          <div
            data-testid="rift-self-mass"
            className="flex items-center gap-1.5 font-mono-tech text-xs font-bold tabular-nums text-white"
          >
            <span className="h-2.5 w-2.5 bg-[#FACC15] shrink-0" />
            <span>{totalMass}</span>
          </div>
          {cellCount > 1 && (
            <>
              <span className="h-3.5 w-px bg-blue-300/20" />
              <span className="font-mono-tech text-[11px] font-bold tabular-nums text-[#FACC15]">
                {cellCount}/16
              </span>
            </>
          )}
          {netTelemetry && (
            <>
              <span className="h-3.5 w-px bg-blue-300/20" />
              <span
                data-testid="rift-ping-badge"
                className={`inline-flex items-center gap-1 font-mono-tech text-[10.5px] font-bold tabular-nums ${pingColorClass}`}
                title={`Độ trễ mạng (${netTelemetry.transport.toUpperCase()})`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${pingDotClass}`} />
                <span>{netTelemetry.rttMs}ms</span>
              </span>
            </>
          )}
          {speedBoostSec > 0 && (
            <>
              <span className="h-3.5 w-px bg-blue-300/20" />
              <span
                data-testid="rift-speed-buff-badge"
                className="inline-flex items-center gap-1 font-mono-tech text-[11px] font-bold tabular-nums text-[#38BDF8]"
              >
                <Zap className="h-3 w-3 text-[#FACC15] fill-[#FACC15]" />
                <span>{speedBoostSec}s</span>
              </span>
            </>
          )}
          {blindSec > 0 && (
            <>
              <span className="h-3.5 w-px bg-blue-300/20" />
              <span
                data-testid="rift-blind-debuff-badge"
                className="inline-flex items-center gap-1 font-mono-tech text-[11px] font-bold tabular-nums text-red-400"
              >
                <EyeOff className="h-3 w-3 text-red-500" />
                <span>{blindSec}s</span>
              </span>
            </>
          )}
          {(hud?.slowSec ?? 0) > 0 && (
            <>
              <span className="h-3.5 w-px bg-blue-300/20" />
              <span
                data-testid="rift-slow-debuff-badge"
                className="inline-flex items-center gap-1 font-mono-tech text-[11px] font-bold tabular-nums text-purple-300"
              >
                <Snail className="h-3 w-3 text-purple-400" />
                <span>-50% {hud?.slowSec}s</span>
              </span>
            </>
          )}
        </div>

        {/* 1:2 Aspect Endfield Tactical Radar matching 10,000 × 20,000 arena */}
        {hud && (
          <div className="relative h-32 w-16 bg-[#050C1B]/82 border border-blue-400/25 overflow-hidden">
            <span className="absolute top-0 left-0 h-2 w-2 border-t border-l border-[#38BDF8]" />
            <span className="absolute bottom-0 right-0 h-2 w-2 border-b border-r border-[#EF4444]" />
            {hud.radarHazards.map(([hx, hy], idx) => (
              <span
                key={`mh_${idx}`}
                className="absolute h-1 w-1 bg-[#38BDF8]/65 -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: `${(hx / hud.width) * 100}%`,
                  top: `${(hy / hud.height) * 100}%`,
                }}
              />
            ))}
            {hud.radarPlayers.map((rp) => (
              <span
                key={`mp_${rp.id}`}
                className={`absolute rounded-full -translate-x-1/2 -translate-y-1/2 ${
                  rp.isSelf
                    ? 'h-2 w-2 bg-[#FACC15] ring-1 ring-[#38BDF8] z-10'
                    : 'h-1.5 w-1.5 bg-slate-300/65'
                }`}
                style={{
                  left: `${(rp.x / hud.width) * 100}%`,
                  top: `${(rp.y / hud.height) * 100}%`,
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* Top-Right Compact Icon-Only Exit Button & Leaderboard */}
      <div className="fixed top-3.5 right-3.5 z-20 flex flex-col items-end gap-2">
        <button
          type="button"
          data-testid="rift-exit-btn"
          onClick={onExit}
          title="Thoát Khe nứt — Quay lại Room Public (ESC)"
          aria-label="Thoát Khe nứt (ESC)"
          className="group relative h-10 w-10 bg-[#071124]/88 hover:bg-[#DC2626] border border-blue-400/35 hover:border-[#EF4444] text-slate-200 hover:text-white inline-flex items-center justify-center transition-colors backdrop-blur-sm cursor-pointer shadow-lg"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0.5 left-0.5 h-1.5 w-1.5 border-t border-l border-[#38BDF8] group-hover:border-white/80"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0.5 right-0.5 h-1.5 w-1.5 border-b border-r border-[#EF4444] group-hover:border-white/80"
          />
          <LogOut className="h-4 w-4" />
        </button>

        {hud && hud.leaderboard.length > 0 && (
          <div className="pointer-events-none w-44 bg-[#071124]/78 border border-blue-400/25 backdrop-blur-sm p-2 text-white">
            <div className="flex items-center justify-between pb-1 mb-1 border-b border-blue-400/15">
              <Crown className="h-3.5 w-3.5 text-[#FACC15]" />
              <span className="font-mono-tech text-[10px] tracking-[0.18em] text-blue-300/70">
                TOP {hud.leaderboard.length}
              </span>
            </div>
            <ol className="space-y-1">
              {hud.leaderboard.slice(0, 5).map((entry, idx) => {
                const isSelf = entry.id === selfId;
                return (
                  <li
                    key={entry.id}
                    className={`flex items-center justify-between gap-1.5 text-[11px] ${
                      isSelf ? 'text-[#38BDF8] font-bold' : 'text-slate-200/90'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono-tech text-[10px] text-slate-400 w-3 shrink-0 tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="truncate">{entry.name}</span>
                    </div>
                    <span className="font-mono-tech text-[10.5px] tabular-nums shrink-0 text-[#FACC15]">
                      {entry.mass}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </div>

      {/* Mobile / Touch Action Buttons */}
      <div className="fixed bottom-9 right-4 z-20 flex sm:hidden items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            const aim = computeLivePointerWorld();
            onEject(aim?.[0], aim?.[1]);
          }}
          aria-label="Phóng khối lượng (W)"
          className="h-12 w-12 rounded-full bg-[#071124]/88 border border-blue-400/45 text-[#38BDF8] active:scale-95 flex items-center justify-center shadow-lg"
        >
          <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
            <circle cx="8" cy="12" r="5" stroke="currentColor" strokeWidth="2" />
            <rect x="16" y="9" width="6" height="6" fill="#FACC15" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => {
            const aim = computeLivePointerWorld();
            onSplit(aim?.[0], aim?.[1]);
          }}
          aria-label="Tách thân (Space)"
          className="h-12 w-12 rounded-full bg-[#2563EB]/90 border border-[#38BDF8] text-white active:scale-95 flex items-center justify-center shadow-lg"
        >
          <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
            <circle cx="7" cy="12" r="4.5" stroke="currentColor" strokeWidth="2" />
            <circle cx="17" cy="12" r="4.5" stroke="#FACC15" strokeWidth="2" />
          </svg>
        </button>
      </div>

      {/* Bottom Icon-First Keybind Hints */}
      <div
        data-testid="rift-controls-hint"
        className={`hidden sm:flex fixed bottom-5 left-1/2 -translate-x-1/2 z-20 items-center gap-3 px-3 py-1.5 bg-[#071124]/75 border border-blue-400/20 backdrop-blur-sm transition-opacity duration-500 hover:opacity-100 ${
          controlsFaded ? 'opacity-30' : 'opacity-90'
        }`}
      >
        <div className="flex items-center gap-1.5 text-blue-200/90" title="Di chuyển & cuộn chuột thu phóng">
          <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
            <rect x="5" y="2.5" width="10" height="15" rx="5" stroke="currentColor" strokeWidth="1.5" />
            <line x1="10" y1="5.5" x2="10" y2="9" stroke="#FACC15" strokeWidth="1.8" />
          </svg>
        </div>
        <span className="h-3 w-px bg-blue-400/20" />
        <button
          type="button"
          onClick={() => {
            const aim = computeLivePointerWorld();
            onSplit(aim?.[0], aim?.[1]);
          }}
          title="Phân tách (Space)"
          className="flex items-center gap-1.5 text-slate-200 hover:text-white cursor-pointer"
        >
          <kbd className="px-1.5 py-0.5 font-mono-tech text-[10px] font-bold border border-blue-400/35 bg-blue-950/60 text-white">
            SPACE
          </kbd>
          <svg viewBox="0 0 24 16" fill="none" className="h-3.5 w-5" aria-hidden="true">
            <circle cx="5.5" cy="8" r="4" stroke="#38BDF8" strokeWidth="1.8" />
            <path d="M10.5 8H13.5" stroke="#FACC15" strokeWidth="1.6" />
            <circle cx="18.5" cy="8" r="4" stroke="#FACC15" strokeWidth="1.8" />
          </svg>
        </button>
        <span className="h-3 w-px bg-blue-400/20" />
        <button
          type="button"
          onClick={() => {
            const aim = computeLivePointerWorld();
            onEject(aim?.[0], aim?.[1]);
          }}
          title="Phóng năng lượng (W)"
          className="flex items-center gap-1.5 text-slate-200 hover:text-white cursor-pointer"
        >
          <kbd className="px-1.5 py-0.5 font-mono-tech text-[10px] font-bold border border-blue-400/35 bg-blue-950/60 text-white">
            W
          </kbd>
          <svg viewBox="0 0 24 16" fill="none" className="h-3.5 w-5" aria-hidden="true">
            <circle cx="6" cy="8" r="4.2" stroke="#38BDF8" strokeWidth="1.8" />
            <path d="M11.5 8H14.5" stroke="currentColor" strokeWidth="1.5" />
            <rect x="16" y="5" width="6" height="6" fill="#FACC15" />
          </svg>
        </button>
      </div>

      {/* Subtle / Hidden-Style Rift-Only Game EXP Bar */}
      <div
        data-testid="rift-hidden-exp-bar"
        className={`fixed inset-x-0 bottom-0 z-20 px-3 pb-1 pt-2 transition-opacity duration-500 hover:opacity-95 ${
          xpFlashActive ? 'opacity-90' : 'opacity-28'
        }`}
      >
        <div className="mx-auto max-w-md flex items-center gap-2">
          <span className="font-mono-tech text-[9.5px] font-bold tracking-wider text-[#38BDF8] tabular-nums shrink-0">
            ◆{gameTier}
          </span>
          <div className="flex-1 h-[3px] bg-slate-800/80 overflow-hidden">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${Math.max(3, Math.round(gameTierProgress * 100))}%`,
                background: 'linear-gradient(90deg, #2563EB 0%, #38BDF8 65%, #FACC15 100%)',
              }}
            />
          </div>
          <span className="font-mono-tech text-[9.5px] text-slate-400 tabular-nums shrink-0">
            {hud?.gameXp ?? 0}
          </span>
        </div>
      </div>

      {/* Redesigned Endfield Respawn Overlay: Hero Prominent RETRY CTA + Compact Icon-Only EXIT */}
      {selfDead && (
        <div
          data-testid="rift-respawn-modal"
          className="fixed inset-0 z-30 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="relative w-full max-w-[310px] bg-[#071124]/95 border border-blue-400/35 shadow-[0_24px_60px_rgba(2,6,23,0.82)] overflow-hidden text-white">
            {/* Corner telemetry brackets */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-2.5 left-2.5 h-2.5 w-2.5 border-t border-l border-[#FACC15]"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-2.5 right-2.5 h-2.5 w-2.5 border-b border-r border-[#EF4444]"
            />

            <div className="h-1.5 w-full bg-[#111827] flex">
              <div className="w-16 bg-[#FACC15]" />
              <div className="w-14 bg-[#2563EB]" />
              <div className="flex-1 bg-[#EF4444]" />
            </div>

            <div className="p-5 flex flex-col items-center gap-4">
              <div className="inline-flex items-center gap-2 px-2.5 py-0.5 border border-red-500/35 bg-red-950/40 font-mono-tech text-[11px] font-bold tracking-[0.22em] text-red-400">
                <span className="h-2 w-2 rotate-45 bg-[#EF4444]" />
                <span>SIGNAL LOST</span>
              </div>

              <div className="w-full grid grid-cols-2 gap-2.5">
                <div className="p-2.5 border border-blue-400/20 bg-slate-900/75 text-center">
                  <div className="text-[10px] font-mono-tech tracking-widest text-slate-400">PEAK</div>
                  <div className="mt-0.5 font-mono-tech text-xl font-bold text-[#FACC15] tabular-nums">
                    {hud?.peakMass ?? 0}
                  </div>
                </div>
                <div className="p-2.5 border border-blue-400/20 bg-slate-900/75 text-center">
                  <div className="text-[10px] font-mono-tech tracking-widest text-slate-400">TIER</div>
                  <div className="mt-0.5 font-mono-tech text-xl font-bold text-[#38BDF8] tabular-nums">
                    ◆{gameTier}
                  </div>
                </div>
              </div>

              {hud?.eatenByName && (
                <div className="font-mono-tech text-[11px] text-slate-400 tracking-wide">
                  × {hud.eatenByName}
                </div>
              )}

              {/* Hero Prominent RETRY + Sleek Icon-Only EXIT */}
              <div className="w-full flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  data-testid="rift-respawn-btn"
                  onClick={onRespawn}
                  className="group relative flex-1 h-12 px-4 bg-[#FACC15] hover:bg-[#FDE047] active:translate-y-[1px] border border-[#FEF08A] text-[#111827] font-display text-sm font-extrabold tracking-[0.14em] uppercase inline-flex items-center justify-center gap-2.5 shadow-[0_0_26px_rgba(250,204,21,0.38)] hover:shadow-[0_0_34px_rgba(250,204,21,0.58)] transition-all cursor-pointer"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 left-0 h-2 w-2 border-t-2 border-l-2 border-[#111827]"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 right-0 h-2 w-2 border-b-2 border-r-2 border-[#111827]"
                  />
                  <RotateCcw className="h-4 w-4 stroke-[2.5] transition-transform duration-300 group-hover:-rotate-90" />
                  <span>RETRY</span>
                </button>

                <button
                  type="button"
                  data-testid="rift-modal-exit-btn"
                  onClick={onExit}
                  title="Thoát Khe nứt — Quay lại Room Public (ESC)"
                  aria-label="Thoát Khe nứt"
                  className="h-12 w-12 shrink-0 bg-slate-900/90 hover:bg-[#DC2626] border border-slate-600/80 hover:border-[#EF4444] text-slate-300 hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  <LogOut className="h-4.5 w-4.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
