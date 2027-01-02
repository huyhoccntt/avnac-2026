import type { NotriStyleConfig } from './board.ts';

/**
 * Coordinates of the secret Spatial Rift placed vertically along the right border at ~5/6 height
 * of the 5000×5000 Public map (5000 × 5/6 = 4166.7 -> y=4168).
 * Box is 104×244 centered at (4948, 4168) -> right edge lands at 4948 + 52 = 5000 (flush ON TOP of border, 0px outside).
 */
export const RIFT_PORTAL_X = 4948;
export const RIFT_PORTAL_Y = 4168;
export const RIFT_PROXIMITY_RADIUS = 460;
export const RIFT_RETURN_DEFAULT_X = 4815;
export const RIFT_RETURN_DEFAULT_Y = 4168;
export const RIFT_RETURN_MIN_X = 4600;
export const RIFT_RETURN_MAX_X = 4910;
export const RIFT_RETURN_MIN_Y = 3860;
export const RIFT_RETURN_MAX_Y = 4480;

/**
 * Coordinates of the RIFT Expedition Protocol Spatial Rift placed horizontally along the bottom
 * border at ~5/6 width of the 5000×5000 Public map (5000 × 5/6 = 4166.7 -> x=4168).
 * Box is 244×104 centered at (4168, 4948) -> bottom edge lands at 4948 + 52 = 5000 (flush on border, 0px outside).
 */
export const EXPEDITION_RIFT_PORTAL_X = 4168;
export const EXPEDITION_RIFT_PORTAL_Y = 4948;
export const EXPEDITION_RIFT_RETURN_DEFAULT_X = 4168;
export const EXPEDITION_RIFT_RETURN_DEFAULT_Y = 4815;

/** Binary opcodes for the dedicated raw WebSocket Rift fast-lane (`/ws-rift`). */
export const RIFT_BIN_OP_INPUT = 1; // [op:u8, x:u16, y:u16] = 5 bytes
export const RIFT_BIN_OP_SPLIT = 2; // [op:u8, x:u16, y:u16] = 5 bytes
export const RIFT_BIN_OP_EJECT = 3; // [op:u8, x:u16, y:u16] = 5 bytes
export const RIFT_BIN_OP_PING = 4; // [op:u8, clientTs:u32] = 5 bytes (echoed verbatim as PONG)
export const RIFT_BIN_OP_RESPAWN = 5; // [op:u8] = 1 byte
export const RIFT_BIN_OP_LEAVE = 6; // [op:u8] = 1 byte (graceful exit -> Cloud Run replies signed result receipt)
export const RIFT_BIN_OP_DELTA = 16; // Server -> Client pure binary 30Hz delta frame (~200-380 bytes)

/** Rift Arena dimensions (10,000 x 20,000) & gameplay constants (ported from staghuntrpg/agar). */
export const RIFT_ARENA_WIDTH = 10000;
export const RIFT_ARENA_HEIGHT = 20000;
export const RIFT_HAZARD_MIN_RADIUS = 72;
export const RIFT_HAZARD_TRIGGER_RATIO = 1.08; // Smaller cells (< 1.08x) can hide inside virus blocks safely
export const RIFT_AETHER_LARGE_SPLIT_MASS = 1500; // Even at mass >= 1500, eating hazard still splits the cell in half

/** Starting mass by account tier */
export const RIFT_START_MASS_REGULAR = 10;
export const RIFT_START_MASS_NOTRI = 25;
export const RIFT_START_MASS_NOTRI_PRO = 50;

/** Special map item spawn probabilities (exact ratios out of 1.0) */
export const RIFT_ITEM_RATE_SPEED = 0.05; // 5% speed boost
export const RIFT_ITEM_RATE_EXP = 0.01; // 1% +10% Rift game EXP
export const RIFT_ITEM_RATE_SLOW = 0.01; // 1% -50% movement speed debuff
export const RIFT_ITEM_RATE_BLIND = 0.005; // 0.5% dark-crimson vision debuff

export type RiftFoodKind = 'normal' | 'speed' | 'exp' | 'blind' | 'slow';
export type RiftHazardKind = 'aether' | 'mother';

export interface RiftFoodPacket {
  id: number;
  x: number;
  y: number;
  r: number;
  c: number; // palette index
  /** Special item kind (omitted for normal square food shards to keep packets tiny). */
  k?: Exclude<RiftFoodKind, 'normal'>;
}

export interface RiftHazardPacket {
  id: number;
  x: number;
  y: number;
  r: number;
  /** Hazard variant: omitted/'aether' = blue Endfield virus; 'mother' = pink food-spawning Agar.io mother cell. */
  k?: RiftHazardKind;
}

export interface RiftEjectedPacket {
  id: number;
  x: number;
  y: number;
  r: number;
  c: string;
}

export interface RiftCellPacket {
  id: number;
  x: number;
  y: number;
  r: number;
  m: number; // mass
  rm: 0 | 1; // canRemerge
}

export interface RiftPlayerPacket {
  id: string;
  name: string;
  avatarId: string;
  customAvatarUrl?: string | null;
  color: string;
  isBot?: boolean;
  isNotri?: boolean;
  isNotriPro?: boolean;
  notriStyle?: NotriStyleConfig;
  alive: boolean;
  totalMass: number;
  peakMass: number;
  gameXp: number;
  gameTier: number;
  gameTierProgress: number; // 0..1 progress within current Rift-only tier
  /** Remaining ms of short-term speed boost item (0 if inactive). */
  speedBoostMs?: number;
  /** Remaining ms of dark-crimson limited-vision debuff (0 if inactive). */
  blindMs?: number;
  /** Remaining ms of 50% movement slow debuff (0 if inactive). */
  slowMs?: number;
  eatenByName?: string | null;
  cells: RiftCellPacket[];
}

export interface RiftLeaderboardEntry {
  id: string;
  name: string;
  avatarId: string;
  customAvatarUrl?: string | null;
  mass: number;
  isBot?: boolean;
}

export interface RiftVisualEvent {
  id: number;
  kind:
    | 'split'
    | 'virus-pop'
    | 'aether-half-split'
    | 'eat-player'
    | 'item-speed'
    | 'item-exp'
    | 'item-blind'
    | 'item-slow';
  x: number;
  y: number;
  r: number;
  playerId: string;
}

export interface RiftStateSnapshot {
  t: number;
  width: number;
  height: number;
  humanCount: number;
  players: RiftPlayerPacket[];
  foods: RiftFoodPacket[];
  hazards: RiftHazardPacket[];
  ejected: RiftEjectedPacket[];
  /** Compact [x, y] pairs of all hazards across the 10k×20k map for the tactical radar. */
  radarHazards?: Array<[number, number]>;
  leaderboard: RiftLeaderboardEntry[];
  events: RiftVisualEvent[];
}

/** Static / rarely-changing player metadata sent only on join/respawn/death/profile change. */
export interface RiftPlayerProfilePacket {
  id: string;
  name: string;
  avatarId: string;
  customAvatarUrl?: string | null;
  color: string;
  isBot?: boolean;
  isNotri?: boolean;
  isNotriPro?: boolean;
  notriStyle?: NotriStyleConfig;
  eatenByName?: string | null;
}

/**
 * Compact numeric player frame tuple:
 * [id, alive(0|1), totalMass, peakMass, gameXp, speedBoostMs, blindMs, slowMs, flatCells]
 * where flatCells = [cellId, x, y, r, m, rm, ...]
 */
export type RiftCompactPlayerTuple = [
  string,
  0 | 1,
  number,
  number,
  number,
  number,
  number,
  number,
  number[],
];

/** Compact food tuple: [id, x, y, r, paletteIdx, kindCode(0=normal,1=speed,2=exp,3=blind,4=slow)] */
export type RiftCompactFoodTuple = [number, number, number, number, number, 0 | 1 | 2 | 3 | 4];

/** Compact hazard tuple: [id, x, y, r, kindCode(0=aether,1=mother)] */
export type RiftCompactHazardTuple = [number, number, number, number, 0 | 1];

/**
 * Ultra-low-latency 30Hz delta frame (~400–900 bytes, fits inside 1 TCP MTU packet).
 * Transmits only viewport food additions/removals, changed player profiles,
 * and throttled leaderboard/radar updates.
 */
export interface RiftDeltaPacket {
  t: number;
  seq: number;
  hc: number;
  p: RiftCompactPlayerTuple[];
  fa?: RiftCompactFoodTuple[];
  fr?: number[];
  ff?: 1;
  h?: RiftCompactHazardTuple[];
  e?: Array<[number, number, number, number, string]>;
  ev?: RiftVisualEvent[];
  pr?: RiftPlayerProfilePacket[];
  pl?: string[];
  lb?: RiftLeaderboardEntry[];
  rh?: Array<[number, number]>;
}

export function riftFoodKindToCode(kind?: RiftFoodKind): 0 | 1 | 2 | 3 | 4 {
  if (kind === 'speed') return 1;
  if (kind === 'exp') return 2;
  if (kind === 'blind') return 3;
  if (kind === 'slow') return 4;
  return 0;
}

export function riftFoodCodeToKind(code: number): Exclude<RiftFoodKind, 'normal'> | undefined {
  if (code === 1) return 'speed';
  if (code === 2) return 'exp';
  if (code === 3) return 'blind';
  if (code === 4) return 'slow';
  return undefined;
}

export function riftHazardKindToCode(kind?: RiftHazardKind): 0 | 1 {
  return kind === 'mother' ? 1 : 0;
}

export function riftHazardCodeToKind(code: number): RiftHazardKind {
  return code === 1 ? 'mother' : 'aether';
}
