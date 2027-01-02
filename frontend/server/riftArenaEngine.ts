import type { NotriStyleConfig } from '../src/types/board.ts';
import {
  RIFT_AETHER_LARGE_SPLIT_MASS,
  RIFT_ARENA_HEIGHT,
  RIFT_ARENA_WIDTH,
  RIFT_HAZARD_MIN_RADIUS,
  RIFT_HAZARD_TRIGGER_RATIO,
  RIFT_ITEM_RATE_BLIND,
  RIFT_ITEM_RATE_EXP,
  RIFT_ITEM_RATE_SLOW,
  RIFT_ITEM_RATE_SPEED,
  RIFT_START_MASS_NOTRI,
  RIFT_START_MASS_NOTRI_PRO,
  RIFT_START_MASS_REGULAR,
  riftFoodKindToCode,
  riftHazardKindToCode,
  type RiftCompactFoodTuple,
  type RiftCompactHazardTuple,
  type RiftCompactPlayerTuple,
  type RiftDeltaPacket,
  type RiftFoodKind,
  type RiftFoodPacket,
  type RiftHazardKind,
  type RiftHazardPacket,
  type RiftLeaderboardEntry,
  type RiftPlayerPacket,
  type RiftPlayerProfilePacket,
  type RiftStateSnapshot,
  type RiftVisualEvent,
} from '../src/types/rift.ts';

/**
 * Physics constants ported faithfully from https://github.com/staghuntrpg/agar
 * (`Config.py`, `GameServer.py`, `entity/Cell.py`, `entity/PlayerCell.py`, `entity/Virus.py`),
 * extended for Anva World's 10,000 × 20,000 Spatial Rift AETHER arena at 30Hz low-latency tick rate.
 */
export const RIFT_TICK_MS = 33; // ~30 ticks / sec (low-latency cadence)
export const RIFT_TICKS_PER_SEC = 30;

export const RIFT_AGAR_CONFIG = {
  borderWidth: RIFT_ARENA_WIDTH,
  borderHeight: RIFT_ARENA_HEIGHT,
  // Food shards & special items across 10,000 x 20,000 arena
  foodMinRadius: 11,
  foodMaxRadius: 19,
  foodTargetAmount: 1350,
  foodSpawnPerInterval: 45,
  spawnIntervalTicks: 18,
  // Special Endfield AETHER blocks (Virus equivalent)
  hazardMinRadius: RIFT_HAZARD_MIN_RADIUS, // 72 (~51.8 mass)
  hazardMaxRadius: Math.round(RIFT_HAZARD_MIN_RADIUS * Math.SQRT2 * 100) / 100,
  hazardMaxPoppedRadius: 48,
  hazardMinAmount: 54,
  hazardMaxAmount: 72,
  hazardShootVelocity: 780,
  // Ejected mass (W key)
  ejectRadius: 36.06,
  ejectRadiusLoss: 42.43,
  ejectCooldownTicks: 4,
  ejectVelocity: 780,
  // Player cells
  playerMinRadius: Math.sqrt(RIFT_START_MASS_REGULAR * 100), // 31.6227766 (10 mass)
  playerMaxRadius: 820,
  playerMinSplitRadius: 59.16079783, // 35 mass
  playerMinEjectRadius: 59.16079783, // 35 mass
  playerMaxCells: 16,
  playerSpeedMultiplier: 1.0,
  playerDecayRate: 0.002, // per second
  playerRecombineBaseSec: 15,
  splitVelocity: 780,
  eatSizeRatio: 1.15,
  eatOverlapDivisor: 3,
  remergeGraceTicks: 16,
  // Special item durations & boosts
  speedBoostDurationTicks: 152, // ~5.0 seconds @ 30Hz
  speedBoostMultiplier: 1.65,
  slowDurationTicks: 152, // ~5.0 seconds @ 30Hz
  slowMultiplier: 0.5, // -50% movement speed
  blindDurationTicks: 212, // ~7.0 seconds @ 30Hz
  // Pink Mother-Cell virus settings (Agar.io style: spawns rings of normal food only)
  motherHazardRatio: 0.24,
  motherFoodSpawnIntervalTicks: 16,
  motherLocalFoodCap: 26,
  motherGlobalFoodMaxBonus: 420,
  // Always maintain exactly 5 planet bots whenever at least 1 human is in the Rift
  fixedBotCount: 5,
} as const;

export function resolveDesiredBotCount(humanCount: number): number {
  if (!Number.isFinite(humanCount) || humanCount <= 0) return 0;
  return RIFT_AGAR_CONFIG.fixedBotCount;
}

/** Funny Agar.io-style cartoon planet bot pool (English planet names) */
export const PLANET_BOT_POOL = [
  { name: 'Earth', avatarId: 'planet_earth', color: '#38BDF8' },
  { name: 'Mars', avatarId: 'planet_mars', color: '#EF4444' },
  { name: 'Moon', avatarId: 'planet_moon', color: '#CBD5E1' },
  { name: 'Saturn', avatarId: 'planet_saturn', color: '#FACC15' },
  { name: 'Jupiter', avatarId: 'planet_jupiter', color: '#F97316' },
  { name: 'Venus', avatarId: 'planet_venus', color: '#F59E0B' },
  { name: 'Neptune', avatarId: 'planet_neptune', color: '#3B82F6' },
  { name: 'Uranus', avatarId: 'planet_uranus', color: '#22D3EE' },
  { name: 'Mercury', avatarId: 'planet_mercury', color: '#94A3B8' },
  { name: 'Pluto', avatarId: 'planet_pluto', color: '#A78BFA' },
  { name: 'Sun', avatarId: 'planet_sun', color: '#FDE047' },
] as const;

const BOT_SLOT_IDS = [
  'bot_planet_1',
  'bot_planet_2',
  'bot_planet_3',
  'bot_planet_4',
  'bot_planet_5',
] as const;

export function resolveRiftStartMass(flags?: {
  isNotri?: boolean;
  isNotriPro?: boolean;
}): number {
  if (flags?.isNotriPro) return RIFT_START_MASS_NOTRI_PRO;
  if (flags?.isNotri) return RIFT_START_MASS_NOTRI;
  return RIFT_START_MASS_REGULAR;
}

export function rollRiftFoodKind(randVal = Math.random()): RiftFoodKind {
  if (randVal < RIFT_ITEM_RATE_BLIND) return 'blind'; // 0.5%
  if (randVal < RIFT_ITEM_RATE_BLIND + RIFT_ITEM_RATE_EXP) return 'exp'; // 1.0%
  if (randVal < RIFT_ITEM_RATE_BLIND + RIFT_ITEM_RATE_EXP + RIFT_ITEM_RATE_SLOW) return 'slow'; // 1.0%
  if (
    randVal <
    RIFT_ITEM_RATE_BLIND + RIFT_ITEM_RATE_EXP + RIFT_ITEM_RATE_SLOW + RIFT_ITEM_RATE_SPEED
  ) {
    return 'speed'; // 5.0%
  }
  return 'normal'; // 92.5%
}

interface InternalCell {
  id: number;
  ownerId: string;
  x: number;
  y: number;
  r: number;
  size: number;
  mass: number;
  tickOfBirth: number;
  canRemerge: boolean;
  isMoving: boolean;
  boostDistance: number;
  boostDirX: number;
  boostDirY: number;
  removed: boolean;
}

interface InternalFood {
  id: number;
  x: number;
  y: number;
  r: number;
  size: number;
  c: number;
  kind: RiftFoodKind;
  removed: boolean;
}

interface InternalHazard {
  id: number;
  x: number;
  y: number;
  r: number;
  size: number;
  kind: RiftHazardKind;
  isMoving: boolean;
  boostDistance: number;
  boostDirX: number;
  boostDirY: number;
  removed: boolean;
}

interface InternalEjected {
  id: number;
  ownerId: string;
  x: number;
  y: number;
  r: number;
  size: number;
  color: string;
  isMoving: boolean;
  boostDistance: number;
  boostDirX: number;
  boostDirY: number;
  tickOfBirth: number;
  removed: boolean;
}

interface InternalPlayer {
  id: string;
  name: string;
  avatarId: string;
  customAvatarUrl?: string | null;
  color: string;
  isBot: boolean;
  isNotri?: boolean;
  isNotriPro?: boolean;
  notriStyle?: NotriStyleConfig;
  mouseX: number;
  mouseY: number;
  lastEjectTick: number;
  alive: boolean;
  eatenByName: string | null;
  gameXp: number;
  peakMass: number;
  kills: number;
  deaths: number;
  joinedAtMs: number;
  speedBoostUntilTick: number;
  blindUntilTick: number;
  slowUntilTick: number;
  respawnAtTick: number;
  botDecisionTick: number;
  cells: InternalCell[];
}

export interface RiftPlayerJoinProfile {
  id: string;
  name: string;
  avatarId: string;
  customAvatarUrl?: string | null;
  color?: string;
  isNotri?: boolean;
  isNotriPro?: boolean;
  notriStyle?: NotriStyleConfig;
}

/**
 * Pure Rift-only game tier calculation (completely independent from account Level/XP).
 */
export function computeRiftGameTier(gameXp: number): { tier: number; progress: number } {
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

function setCellRadius(cell: { r: number; size: number; mass: number }, radius: number): void {
  const safeR = Math.max(1, radius);
  cell.r = safeR;
  cell.size = safeR * safeR;
  cell.mass = cell.size / 100;
}

interface PlayerDeltaTracker {
  seq: number;
  sentFoodIds: Set<number>;
  sentProfileSignatures: Map<string, string>;
  lastLeaderboardTick: number;
  lastRadarTick: number;
  lastRadarCount: number;
}

export interface BotCoopPlan {
  botId: string;
  targetId: string;
  role: 'chase' | 'cut-left' | 'cut-right';
  aimX: number;
  aimY: number;
}

const FOOD_GRID_CELL = 500;

export class RiftArenaEngine {
  public readonly width: number;
  public readonly height: number;
  private readonly foodGridCols: number;
  private readonly foodGridRows: number;
  private tickCounter: number;
  private nextNodeId: number;
  private nextEventId: number;
  private nextPlayerNetId: number;
  private readonly players: Map<string, InternalPlayer>;
  private readonly playerNetIds: Map<string, number>;
  private readonly foods: Map<number, InternalFood>;
  private readonly foodGrid: Map<number, Set<InternalFood>>;
  private readonly specialFoods: Map<number, InternalFood>;
  private indexedFoodCount: number;
  private readonly hazards: Map<number, InternalHazard>;
  private readonly ejected: Map<number, InternalEjected>;
  private readonly deltaTrackers: Map<string, PlayerDeltaTracker>;
  private readonly botCoopPlans: Map<string, BotCoopPlan>;
  private pendingEvents: RiftVisualEvent[];

  constructor(
    width: number = RIFT_AGAR_CONFIG.borderWidth,
    height: number = RIFT_AGAR_CONFIG.borderHeight
  ) {
    this.width = width;
    this.height = height;
    this.foodGridCols = Math.max(1, Math.ceil(width / FOOD_GRID_CELL));
    this.foodGridRows = Math.max(1, Math.ceil(height / FOOD_GRID_CELL));
    this.tickCounter = 0;
    this.nextNodeId = 1;
    this.nextEventId = 1;
    this.nextPlayerNetId = 1;
    this.players = new Map();
    this.playerNetIds = new Map();
    this.foods = new Map();
    this.foodGrid = new Map();
    this.specialFoods = new Map();
    this.indexedFoodCount = 0;
    this.hazards = new Map();
    this.ejected = new Map();
    this.deltaTrackers = new Map();
    this.botCoopPlans = new Map();
    this.pendingEvents = [];

    this.populateInitialArena();
  }

  public getPlayerNetId(playerId: string): number {
    let nid = this.playerNetIds.get(playerId);
    if (nid === undefined) {
      nid = this.nextPlayerNetId;
      this.nextPlayerNetId = this.nextPlayerNetId >= 65000 ? 1 : this.nextPlayerNetId + 1;
      this.playerNetIds.set(playerId, nid);
    }
    return nid;
  }

  private getFoodBucketKey(x: number, y: number): number {
    const gx = Math.max(0, Math.min(this.foodGridCols - 1, Math.floor(x / FOOD_GRID_CELL)));
    const gy = Math.max(0, Math.min(this.foodGridRows - 1, Math.floor(y / FOOD_GRID_CELL)));
    return gy * this.foodGridCols + gx;
  }

  private indexFood(food: InternalFood): void {
    const key = this.getFoodBucketKey(food.x, food.y);
    let bucket = this.foodGrid.get(key);
    if (!bucket) {
      bucket = new Set();
      this.foodGrid.set(key, bucket);
    }
    bucket.add(food);
    if (food.kind !== 'normal') {
      this.specialFoods.set(food.id, food);
    }
    this.indexedFoodCount += 1;
  }

  private deleteFood(food: InternalFood): void {
    food.removed = true;
    if (this.foods.delete(food.id)) {
      this.indexedFoodCount = Math.max(0, this.indexedFoodCount - 1);
    }
    const key = this.getFoodBucketKey(food.x, food.y);
    const bucket = this.foodGrid.get(key);
    if (bucket) {
      bucket.delete(food);
      if (bucket.size === 0) this.foodGrid.delete(key);
    }
    if (food.kind !== 'normal') {
      this.specialFoods.delete(food.id);
    }
  }

  private ensureFoodGridFresh(): void {
    // Zero-cost check in production (`foods.size === indexedFoodCount`); transparently reconciles white-box test mutations
    if (this.foods.size === this.indexedFoodCount && this.foods.size > 16) return;
    if (this.foods.size === this.indexedFoodCount && this.foods.size === 0 && this.foodGrid.size === 0) return;
    this.foodGrid.clear();
    this.specialFoods.clear();
    this.indexedFoodCount = 0;
    for (const food of this.foods.values()) {
      if (food.removed) continue;
      this.indexFood(food);
    }
  }

  private forEachFoodInRect(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    cb: (food: InternalFood) => void
  ): void {
    const gx0 = Math.max(0, Math.min(this.foodGridCols - 1, Math.floor(minX / FOOD_GRID_CELL)));
    const gx1 = Math.max(0, Math.min(this.foodGridCols - 1, Math.floor(maxX / FOOD_GRID_CELL)));
    const gy0 = Math.max(0, Math.min(this.foodGridRows - 1, Math.floor(minY / FOOD_GRID_CELL)));
    const gy1 = Math.max(0, Math.min(this.foodGridRows - 1, Math.floor(maxY / FOOD_GRID_CELL)));
    for (let gy = gy0; gy <= gy1; gy += 1) {
      const rowOff = gy * this.foodGridCols;
      for (let gx = gx0; gx <= gx1; gx += 1) {
        const bucket = this.foodGrid.get(rowOff + gx);
        if (!bucket) continue;
        for (const food of bucket) {
          if (!food.removed) cb(food);
        }
      }
    }
  }

  public getBotCoopPlans(): BotCoopPlan[] {
    return Array.from(this.botCoopPlans.values());
  }

  public getBotCount(): number {
    let count = 0;
    for (const p of this.players.values()) {
      if (p.isBot) count += 1;
    }
    return count;
  }

  private getTargetFoodAmount(): number {
    const areaScale = (this.width * this.height) / (RIFT_ARENA_WIDTH * RIFT_ARENA_HEIGHT);
    return Math.max(160, Math.round(RIFT_AGAR_CONFIG.foodTargetAmount * Math.min(1.5, Math.max(0.12, areaScale))));
  }

  private getTargetHazardAmount(): number {
    const areaScale = (this.width * this.height) / (RIFT_ARENA_WIDTH * RIFT_ARENA_HEIGHT);
    return Math.max(8, Math.round(RIFT_AGAR_CONFIG.hazardMinAmount * Math.min(1.5, Math.max(0.14, areaScale))));
  }

  private populateInitialArena(): void {
    const foodTarget = this.getTargetFoodAmount();
    while (this.foods.size < foodTarget) {
      this.spawnFood();
    }
    const hazardTarget = this.getTargetHazardAmount();
    while (this.hazards.size < hazardTarget) {
      this.spawnHazard();
    }
  }

  public getHumanCount(): number {
    let count = 0;
    for (const p of this.players.values()) {
      if (!p.isBot) count += 1;
    }
    return count;
  }

  public getHumanIds(): string[] {
    const ids: string[] = [];
    for (const p of this.players.values()) {
      if (!p.isBot) ids.push(p.id);
    }
    return ids;
  }

  public hasPlayer(playerId: string): boolean {
    return this.players.has(playerId);
  }

  public joinPlayer(profile: RiftPlayerJoinProfile): RiftPlayerPacket {
    const existing = this.players.get(profile.id);
    if (existing) {
      existing.name = profile.name;
      existing.avatarId = profile.avatarId;
      existing.customAvatarUrl = profile.customAvatarUrl ?? null;
      existing.isNotri = profile.isNotri;
      existing.isNotriPro = profile.isNotriPro;
      existing.notriStyle = profile.notriStyle;
      if (!existing.alive || existing.cells.length === 0) {
        this.spawnPlayerCells(existing);
      }
      this.reconcileBots();
      return this.serializePlayer(existing);
    }

    const player: InternalPlayer = {
      id: profile.id,
      name: profile.name,
      avatarId: profile.avatarId,
      customAvatarUrl: profile.customAvatarUrl ?? null,
      color: profile.color || '#2563EB',
      isBot: false,
      isNotri: profile.isNotri,
      isNotriPro: profile.isNotriPro,
      notriStyle: profile.notriStyle,
      mouseX: this.width / 2,
      mouseY: this.height / 2,
      lastEjectTick: -999,
      alive: true,
      eatenByName: null,
      gameXp: 0,
      peakMass: 0,
      kills: 0,
      deaths: 0,
      joinedAtMs: Date.now(),
      speedBoostUntilTick: 0,
      blindUntilTick: 0,
      slowUntilTick: 0,
      respawnAtTick: 0,
      botDecisionTick: 0,
      cells: [],
    };
    this.players.set(player.id, player);
    this.spawnPlayerCells(player);
    this.reconcileBots();
    return this.serializePlayer(player);
  }

  public getPlayerSessionStats(playerId: string): {
    playerName: string;
    peakMass: number;
    finalMass: number;
    gameXp: number;
    gameTier: number;
    kills: number;
    deaths: number;
    durationSec: number;
  } | null {
    const p = this.players.get(playerId);
    if (!p) return null;
    const finalMass = Math.round(p.cells.reduce((sum, c) => sum + c.mass, 0));
    const { tier } = computeRiftGameTier(p.gameXp);
    return {
      playerName: p.name,
      peakMass: Math.round(Math.max(p.peakMass, finalMass)),
      finalMass,
      gameXp: Math.round(p.gameXp),
      gameTier: tier,
      kills: p.kills,
      deaths: p.deaths,
      durationSec: Math.max(0, Math.round((Date.now() - p.joinedAtMs) / 1000)),
    };
  }

  public leavePlayer(playerId: string): void {
    const player = this.players.get(playerId);
    this.deltaTrackers.delete(playerId);
    if (!player) return;
    for (const c of player.cells) {
      c.removed = true;
    }
    player.cells = [];
    this.players.delete(playerId);
    this.reconcileBots();
  }

  public respawnPlayer(playerId: string): boolean {
    const player = this.players.get(playerId);
    if (!player || player.isBot) return false;
    if (player.alive && player.cells.length > 0) return true;
    player.gameXp = 0;
    player.peakMass = 0;
    player.eatenByName = null;
    player.speedBoostUntilTick = 0;
    player.blindUntilTick = 0;
    player.slowUntilTick = 0;
    this.spawnPlayerCells(player);
    return true;
  }

  public setPlayerInput(playerId: string, mouseX: number, mouseY: number): void {
    const player = this.players.get(playerId);
    if (!player || !player.alive) return;
    if (Number.isFinite(mouseX) && Number.isFinite(mouseY)) {
      player.mouseX = Math.max(-500, Math.min(this.width + 500, mouseX));
      player.mouseY = Math.max(-500, Math.min(this.height + 500, mouseY));
    }
  }

  /**
   * Spacebar Split — ported directly from `GameServer.splitCells` & `splitPlayerCell`.
   */
  public splitPlayer(playerId: string): boolean {
    const player = this.players.get(playerId);
    if (!player || !player.alive || player.cells.length === 0) return false;

    const ordered = [...player.cells].sort((a, b) => a.tickOfBirth - b.tickOfBirth);
    let didSplit = false;

    for (const cell of ordered) {
      if (cell.removed) continue;
      if (cell.r < RIFT_AGAR_CONFIG.playerMinSplitRadius) continue;
      if (player.cells.length >= RIFT_AGAR_CONFIG.playerMaxCells) break;

      let dx = player.mouseX - cell.x;
      let dy = player.mouseY - cell.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1) {
        dx = 1;
        dy = 0;
      }
      const angle = Math.atan2(dy, dx);
      if (this.splitSingleCell(player, cell, angle, cell.mass * 0.5)) {
        didSplit = true;
      }
    }

    if (didSplit && player.cells[0]) {
      this.pushEvent('split', player.cells[0].x, player.cells[0].y, player.cells[0].r, player.id);
    }
    return didSplit;
  }

  /**
   * W-key Eject Mass — ported directly from `GameServer.ejectMass`.
   */
  public ejectPlayerMass(playerId: string): boolean {
    const player = this.players.get(playerId);
    if (!player || !player.alive || player.cells.length === 0) return false;
    if (this.tickCounter - player.lastEjectTick < RIFT_AGAR_CONFIG.ejectCooldownTicks) {
      return false;
    }

    let ejectedAny = false;
    for (const cell of player.cells) {
      if (cell.removed) continue;
      if (cell.r < RIFT_AGAR_CONFIG.playerMinEjectRadius) continue;

      let dx = player.mouseX - cell.x;
      let dy = player.mouseY - cell.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1) {
        dx /= dist;
        dy /= dist;
      } else {
        dx = 1;
        dy = 0;
      }

      const lossSq = RIFT_AGAR_CONFIG.ejectRadiusLoss * RIFT_AGAR_CONFIG.ejectRadiusLoss;
      const remainingSq = cell.size - lossSq;
      if (remainingSq < RIFT_AGAR_CONFIG.playerMinRadius * RIFT_AGAR_CONFIG.playerMinRadius) {
        continue;
      }
      setCellRadius(cell, Math.sqrt(remainingSq));

      const spread = (Math.random() - 0.5) * 0.28;
      const angle = Math.atan2(dy, dx) + spread;
      const startX = cell.x + Math.cos(angle) * cell.r;
      const startY = cell.y + Math.sin(angle) * cell.r;
      const shard: InternalEjected = {
        id: this.nextNodeId++,
        ownerId: player.id,
        x: Math.max(20, Math.min(this.width - 20, startX)),
        y: Math.max(20, Math.min(this.height - 20, startY)),
        r: RIFT_AGAR_CONFIG.ejectRadius,
        size: RIFT_AGAR_CONFIG.ejectRadius * RIFT_AGAR_CONFIG.ejectRadius,
        color: player.color,
        isMoving: true,
        boostDistance: RIFT_AGAR_CONFIG.ejectVelocity,
        boostDirX: Math.cos(angle),
        boostDirY: Math.sin(angle),
        tickOfBirth: this.tickCounter,
        removed: false,
      };
      this.ejected.set(shard.id, shard);
      ejectedAny = true;
    }

    if (ejectedAny) {
      player.lastEjectTick = this.tickCounter;
    }
    return ejectedAny;
  }

  /**
   * Advances simulation by 1 tick (40ms = 25Hz).
   */
  public step(): void {
    this.tickCounter += 1;
    this.ensureFoodGridFresh();

    // 1. Update lightweight AI bots
    this.stepBots();

    // 2. Move boosted ejected shards & resolve ejected -> AETHER block feeding
    for (const shard of this.ejected.values()) {
      if (shard.removed) continue;
      if (shard.isMoving) {
        this.applyBoost(shard);
      }
      for (const hz of this.hazards.values()) {
        if (hz.removed) continue;
        const dist = Math.hypot(shard.x - hz.x, shard.y - hz.y);
        if (dist < hz.r - shard.r / 20) {
          shard.removed = true;
          this.ejected.delete(shard.id);
          const nextR = Math.sqrt(hz.size + shard.size);
          if (nextR >= RIFT_AGAR_CONFIG.hazardMaxRadius) {
            hz.r = RIFT_AGAR_CONFIG.hazardMinRadius;
            hz.size = hz.r * hz.r;
            if (this.hazards.size < RIFT_AGAR_CONFIG.hazardMaxAmount) {
              const angle = Math.atan2(shard.boostDirY, shard.boostDirX);
              this.shootHazard(hz, angle);
            }
          } else {
            hz.r = nextR;
            hz.size = nextR * nextR;
          }
          break;
        }
      }
    }

    // 3. Move boosted AETHER blocks
    for (const hz of this.hazards.values()) {
      if (hz.removed || !hz.isMoving) continue;
      this.applyBoost(hz);
    }

    // 4. Move player cells, apply boost, auto-split at cap, and 1s decay
    const allCells: InternalCell[] = [];
    for (const player of this.players.values()) {
      if (!player.alive) continue;
      for (const cell of player.cells) {
        if (cell.removed) continue;
        this.movePlayerCell(cell, player);
        if (cell.isMoving) {
          this.applyBoost(cell);
        }
        this.checkAutoSplit(cell, player);
        if ((this.tickCounter + 3) % RIFT_TICKS_PER_SEC === 0) {
          this.applyDecay(cell);
        }
        allCells.push(cell);
      }
    }

    // 5. Own-cell rigid repulsion & remerging
    for (const player of this.players.values()) {
      if (!player.alive || player.cells.length < 2) continue;
      const cells = player.cells;
      for (let i = 0; i < cells.length; i += 1) {
        const a = cells[i];
        if (a.removed) continue;
        for (let j = i + 1; j < cells.length; j += 1) {
          const b = cells[j];
          if (b.removed) continue;
          const ageA = this.tickCounter - a.tickOfBirth;
          const ageB = this.tickCounter - b.tickOfBirth;
          if (ageA < RIFT_AGAR_CONFIG.remergeGraceTicks || ageB < RIFT_AGAR_CONFIG.remergeGraceTicks) {
            continue;
          }
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minDist = a.r + b.r;
          if (dist >= minDist) continue;

          if (a.canRemerge && b.canRemerge) {
            const big = a.r >= b.r ? a : b;
            const small = a.r >= b.r ? b : a;
            if (dist < big.r - small.r / RIFT_AGAR_CONFIG.eatOverlapDivisor) {
              setCellRadius(big, Math.sqrt(big.size + small.size));
              small.removed = true;
            }
          } else {
            const safeDist = dist > 0.001 ? dist : 1;
            const nx = dist > 0.001 ? dx / safeDist : Math.cos(i + j);
            const ny = dist > 0.001 ? dy / safeDist : Math.sin(i + j);
            const push = minDist - dist;
            const totalSize = a.size + b.size;
            const r1 = (push * a.size) / totalSize;
            const r2 = (push * b.size) / totalSize;
            a.x -= nx * r2;
            a.y -= ny * r2;
            b.x += nx * r1;
            b.y += ny * r1;
            this.clampCellToArena(a);
            this.clampCellToArena(b);
          }
        }
      }
    }

    // 6. Food, Special Items, Ejected Mass, AETHER blocks, and Player-vs-Player eating
    for (const cell of allCells) {
      if (cell.removed) continue;
      const owner = this.players.get(cell.ownerId);
      if (!owner || !owner.alive) continue;

      // 6a. Eat square food shards & special items via O(1) spatial hash grid (~10 checks vs 1,350!)
      const eatRadius = cell.r + 32;
      this.forEachFoodInRect(
        cell.x - eatRadius,
        cell.x + eatRadius,
        cell.y - eatRadius,
        cell.y + eatRadius,
        (food) => {
          const dx = cell.x - food.x;
          const dy = cell.y - food.y;
          const threshold = cell.r - food.r / RIFT_AGAR_CONFIG.eatOverlapDivisor;
          if (Math.abs(dx) > threshold || Math.abs(dy) > threshold) return;
          if (dx * dx + dy * dy < threshold * threshold) {
            this.deleteFood(food);
            setCellRadius(cell, Math.sqrt(cell.size + food.size));

            if (food.kind === 'speed') {
              owner.speedBoostUntilTick = this.tickCounter + RIFT_AGAR_CONFIG.speedBoostDurationTicks;
              owner.gameXp += 4;
              this.pushEvent('item-speed', food.x, food.y, cell.r, owner.id);
            } else if (food.kind === 'slow') {
              owner.slowUntilTick = this.tickCounter + RIFT_AGAR_CONFIG.slowDurationTicks;
              owner.gameXp += 4;
              this.pushEvent('item-slow', food.x, food.y, cell.r, owner.id);
            } else if (food.kind === 'exp') {
              const bonusXp = Math.max(15, Math.round(owner.gameXp * 0.1));
              owner.gameXp += bonusXp;
              this.pushEvent('item-exp', food.x, food.y, cell.r, owner.id);
            } else if (food.kind === 'blind') {
              owner.blindUntilTick = this.tickCounter + RIFT_AGAR_CONFIG.blindDurationTicks;
              owner.gameXp += 6;
              this.pushEvent('item-blind', food.x, food.y, cell.r, owner.id);
            } else {
              owner.gameXp += Math.max(1, Math.round(food.size / 140));
            }
          }
        }
      );

      // 6b. Eat ejected shards
      for (const shard of this.ejected.values()) {
        if (shard.removed) continue;
        if (shard.ownerId === owner.id && this.tickCounter - shard.tickOfBirth < 6) continue;
        const dist = Math.hypot(cell.x - shard.x, cell.y - shard.y);
        if (
          cell.r >= shard.r * RIFT_AGAR_CONFIG.eatSizeRatio &&
          dist < cell.r - shard.r / RIFT_AGAR_CONFIG.eatOverlapDivisor
        ) {
          shard.removed = true;
          this.ejected.delete(shard.id);
          setCellRadius(cell, Math.sqrt(cell.size + shard.size));
          if (shard.ownerId !== owner.id) {
            owner.gameXp += 4;
          }
        }
      }

      // 6c. Endfield AETHER Block interaction:
      // - Small cell (r < hazard.r * 1.08): hides safely inside the AETHER block!
      // - Medium cell (r >= hazard.r * 1.08 && mass < 1500): consumes AETHER & bursts into multiple pieces
      // - Large cell (mass >= 1500): STILL splits cleanly IN HALF (phân tách làm đôi - 2 pieces)!
      for (const hz of this.hazards.values()) {
        if (hz.removed) continue;
        if (cell.r < hz.r * RIFT_HAZARD_TRIGGER_RATIO) continue;
        const dist = Math.hypot(cell.x - hz.x, cell.y - hz.y);
        if (dist < cell.r - hz.r / RIFT_AGAR_CONFIG.eatOverlapDivisor) {
          hz.removed = true;
          this.hazards.delete(hz.id);
          const isLargeMass = cell.mass >= RIFT_AETHER_LARGE_SPLIT_MASS;
          setCellRadius(cell, Math.sqrt(cell.size + hz.size));

          if (isLargeMass) {
            // Even at mass >= 1500, eating AETHER still splits the cell in half (làm đôi)!
            owner.gameXp += 20;
            if (owner.cells.length < RIFT_AGAR_CONFIG.playerMaxCells) {
              const angle = Math.atan2(owner.mouseY - cell.y, owner.mouseX - cell.x);
              this.splitSingleCell(owner, cell, angle, cell.mass * 0.5);
            }
            this.pushEvent('aether-half-split', hz.x, hz.y, hz.r, owner.id);
          } else {
            owner.gameXp += 10;
            this.explodeCellFromHazard(owner, cell);
            this.pushEvent('virus-pop', hz.x, hz.y, hz.r, owner.id);
          }
          // At most one AETHER split per cell per tick so a freshly halved cell doesn't double-pop instantaneously
          break;
        }
      }
    }

    // 6d. Player vs Player eating
    for (let i = 0; i < allCells.length; i += 1) {
      const a = allCells[i];
      if (a.removed) continue;
      for (let j = i + 1; j < allCells.length; j += 1) {
        const b = allCells[j];
        if (b.removed || a.ownerId === b.ownerId) continue;

        const hunter = a.r >= b.r ? a : b;
        const prey = a.r >= b.r ? b : a;
        if (hunter.r < prey.r * RIFT_AGAR_CONFIG.eatSizeRatio) continue;

        const dist = Math.hypot(hunter.x - prey.x, hunter.y - prey.y);
        if (dist < hunter.r - prey.r / RIFT_AGAR_CONFIG.eatOverlapDivisor) {
          prey.removed = true;
          setCellRadius(hunter, Math.sqrt(hunter.size + prey.size));
          const hunterOwner = this.players.get(hunter.ownerId);
          const preyOwner = this.players.get(prey.ownerId);
          if (hunterOwner) {
            hunterOwner.gameXp += Math.max(8, Math.round(prey.mass * 0.65));
            if (preyOwner && preyOwner.cells.every((c) => c.removed)) {
              hunterOwner.kills += 1;
            }
            this.pushEvent('eat-player', prey.x, prey.y, prey.r, hunterOwner.id);
          }
          if (preyOwner && hunterOwner) {
            preyOwner.eatenByName = hunterOwner.name;
          }
        }
      }
    }

    // 7. Prune removed cells & update alive/peakMass state
    for (const player of this.players.values()) {
      if (!player.alive) {
        if (player.isBot && this.tickCounter >= player.respawnAtTick) {
          player.gameXp = 0;
          player.peakMass = 0;
          player.eatenByName = null;
          player.speedBoostUntilTick = 0;
          player.blindUntilTick = 0;
          player.slowUntilTick = 0;
          // Roll a different planet identity upon bot respawn!
          this.rerollPlanetBotIdentity(player);
          this.spawnPlayerCells(player);
        }
        continue;
      }
      player.cells = player.cells.filter((c) => !c.removed);
      if (player.cells.length === 0) {
        player.alive = false;
        player.deaths += 1;
        if (player.isBot) {
          player.respawnAtTick = this.tickCounter + 66;
        }
      } else {
        const totalMass = player.cells.reduce((sum, c) => sum + c.mass, 0);
        if (totalMass > player.peakMass) {
          player.peakMass = totalMass;
        }
      }
    }

    // 8. Pink Mother-Cell viruses periodically eject rings of normal energy shards (NEVER special items!)
    if (this.tickCounter % RIFT_AGAR_CONFIG.motherFoodSpawnIntervalTicks === 0) {
      this.emitMotherCellFoods();
    }

    // 9. Respawn square food shards, special items & AETHER / Mother-Cell viruses periodically
    if (this.tickCounter % RIFT_AGAR_CONFIG.spawnIntervalTicks === 0) {
      const foodTarget = this.getTargetFoodAmount();
      let spawned = 0;
      while (this.foods.size < foodTarget && spawned < RIFT_AGAR_CONFIG.foodSpawnPerInterval) {
        this.spawnFood();
        spawned += 1;
      }
      const hazardTarget = this.getTargetHazardAmount();
      if (this.hazards.size < hazardTarget) {
        this.spawnHazard();
      }
    }
  }

  public clearPendingEvents(): void {
    this.pendingEvents = [];
  }

  private computePlayerViewport(playerId: string): {
    cx: number;
    cy: number;
    padX: number;
    padY: number;
  } {
    const target = this.players.get(playerId);
    let cx = this.width / 2;
    let cy = this.height / 2;
    let padX = 2400;
    let padY = 1750;

    if (target && target.alive && target.cells.length > 0) {
      let sumX = 0;
      let sumY = 0;
      let sumR = 0;
      for (const c of target.cells) {
        sumX += c.x;
        sumY += c.y;
        sumR += c.r;
      }
      cx = sumX / target.cells.length;
      cy = sumY / target.cells.length;
      const scaleExpand = Math.min(2.4, Math.max(1, sumR / 150));
      padX = Math.round(2200 * scaleExpand);
      padY = Math.round(1650 * scaleExpand);
    }
    return { cx, cy, padX, padY };
  }

  private getProfileSignature(p: InternalPlayer): string {
    return `${p.name}|${p.avatarId}|${p.customAvatarUrl ?? ''}|${p.color}|${p.eatenByName ?? ''}|${p.isBot ? 1 : 0}|${p.isNotri ? 1 : 0}|${p.isNotriPro ? 1 : 0}`;
  }

  private serializePlayerProfile(p: InternalPlayer): RiftPlayerProfilePacket {
    return {
      id: p.id,
      name: p.name,
      avatarId: p.avatarId,
      customAvatarUrl: p.customAvatarUrl ?? null,
      color: p.color,
      isBot: p.isBot || undefined,
      isNotri: p.isNotri || undefined,
      isNotriPro: p.isNotriPro || undefined,
      notriStyle: p.notriStyle,
      eatenByName: p.eatenByName,
    };
  }

  /**
   * Builds a viewport-culled full keyframe snapshot tailored to one human player.
   * When `seedDeltaTracker` is true, initializes the player's delta cache from this exact
   * keyframe so subsequent 30Hz `getDeltaForPlayer` frames only transmit diffs (< 1KB).
   */
  public getSnapshotForPlayer(playerId: string, seedDeltaTracker = false): RiftStateSnapshot {
    const { cx, cy, padX, padY } = this.computePlayerViewport(playerId);

    const players: RiftPlayerPacket[] = [];
    const leaderboard: RiftLeaderboardEntry[] = [];
    const seededProfiles = seedDeltaTracker ? new Map<string, string>() : null;
    for (const p of this.players.values()) {
      const serialized = this.serializePlayer(p);
      players.push(serialized);
      if (seededProfiles) {
        seededProfiles.set(p.id, this.getProfileSignature(p));
      }
      if (p.alive && serialized.totalMass > 0) {
        leaderboard.push({
          id: p.id,
          name: p.name,
          avatarId: p.avatarId,
          customAvatarUrl: p.customAvatarUrl ?? null,
          mass: serialized.totalMass,
          isBot: p.isBot || undefined,
        });
      }
    }
    leaderboard.sort((a, b) => b.mass - a.mass);

    this.ensureFoodGridFresh();
    const foods: RiftFoodPacket[] = [];
    const seededFoods = seedDeltaTracker ? new Set<number>() : null;
    this.forEachFoodInRect(cx - padX, cx + padX, cy - padY, cy + padY, (f) => {
      if (Math.abs(f.x - cx) > padX || Math.abs(f.y - cy) > padY) return;
      if (seededFoods) seededFoods.add(f.id);
      const pkt: RiftFoodPacket = {
        id: f.id,
        x: Math.round(f.x),
        y: Math.round(f.y),
        r: Math.round(f.r),
        c: f.c,
      };
      if (f.kind !== 'normal') pkt.k = f.kind;
      foods.push(pkt);
    });

    const hazards: RiftHazardPacket[] = [];
    const radarHazards: Array<[number, number]> = [];
    for (const h of this.hazards.values()) {
      const rx = Math.round(h.x);
      const ry = Math.round(h.y);
      radarHazards.push([rx, ry]);
      if (Math.abs(h.x - cx) <= padX + 200 && Math.abs(h.y - cy) <= padY + 200) {
        const pkt: RiftHazardPacket = { id: h.id, x: rx, y: ry, r: Math.round(h.r) };
        if (h.kind === 'mother') pkt.k = 'mother';
        hazards.push(pkt);
      }
    }

    if (seedDeltaTracker && seededFoods && seededProfiles) {
      this.deltaTrackers.set(playerId, {
        seq: 0,
        sentFoodIds: seededFoods,
        sentProfileSignatures: seededProfiles,
        lastLeaderboardTick: this.tickCounter,
        lastRadarTick: this.tickCounter,
        lastRadarCount: radarHazards.length,
      });
    }

    const ejected: Array<{ id: number; x: number; y: number; r: number; c: string }> = [];
    for (const e of this.ejected.values()) {
      if (Math.abs(e.x - cx) > padX || Math.abs(e.y - cy) > padY) continue;
      ejected.push({
        id: e.id,
        x: Math.round(e.x),
        y: Math.round(e.y),
        r: Math.round(e.r),
        c: e.color,
      });
    }

    const events = this.pendingEvents.filter(
      (ev) => Math.abs(ev.x - cx) <= padX && Math.abs(ev.y - cy) <= padY
    );

    return {
      t: Date.now(),
      width: this.width,
      height: this.height,
      humanCount: this.getHumanCount(),
      players,
      foods,
      hazards,
      ejected,
      radarHazards,
      leaderboard: leaderboard.slice(0, 6),
      events,
    };
  }

  /**
   * Builds a single-MTU (< 1KB typical) 30Hz delta packet for a subscribed player.
   * Only call when the socket is writable (or critical events exist) so `sentFoodIds`
   * stays 100% in sync with what the client actually received.
   */
  public getDeltaForPlayer(playerId: string): {
    delta: RiftDeltaPacket;
    hasCriticalEvent: boolean;
  } {
    const { cx, cy, padX, padY } = this.computePlayerViewport(playerId);
    let tracker = this.deltaTrackers.get(playerId);
    let forceFullFoods = false;
    if (!tracker) {
      tracker = {
        seq: 0,
        sentFoodIds: new Set<number>(),
        sentProfileSignatures: new Map<string, string>(),
        lastLeaderboardTick: -999,
        lastRadarTick: -999,
        lastRadarCount: -1,
      };
      this.deltaTrackers.set(playerId, tracker);
      forceFullFoods = true;
    }

    tracker.seq += 1;

    // 1. Compact player physics tuples + changed profiles only
    const pTuples: RiftCompactPlayerTuple[] = [];
    const changedProfiles: RiftPlayerProfilePacket[] = [];
    const activePlayerIds = new Set<string>();
    const needLeaderboard = this.tickCounter - tracker.lastLeaderboardTick >= 12 || tracker.seq === 1;
    const leaderboard: RiftLeaderboardEntry[] | null = needLeaderboard ? [] : null;

    for (const p of this.players.values()) {
      activePlayerIds.add(p.id);
      const totalMass = Math.round(p.cells.reduce((sum, c) => sum + c.mass, 0));
      const peakMass = Math.round(Math.max(p.peakMass, totalMass));
      const speedBoostMs = Math.max(0, (p.speedBoostUntilTick - this.tickCounter) * RIFT_TICK_MS);
      const blindMs = Math.max(0, (p.blindUntilTick - this.tickCounter) * RIFT_TICK_MS);
      const slowMs = Math.max(0, (p.slowUntilTick - this.tickCounter) * RIFT_TICK_MS);
      const flatCells: number[] = [];
      for (const c of p.cells) {
        flatCells.push(
          c.id,
          Math.round(c.x * 10) / 10,
          Math.round(c.y * 10) / 10,
          Math.round(c.r * 10) / 10,
          Math.round(c.mass),
          c.canRemerge ? 1 : 0
        );
      }
      pTuples.push([
        p.id,
        p.alive ? 1 : 0,
        totalMass,
        peakMass,
        Math.round(p.gameXp),
        speedBoostMs,
        blindMs,
        slowMs,
        flatCells,
      ]);

      const sig = this.getProfileSignature(p);
      if (tracker.sentProfileSignatures.get(p.id) !== sig) {
        tracker.sentProfileSignatures.set(p.id, sig);
        changedProfiles.push(this.serializePlayerProfile(p));
      }

      if (leaderboard && p.alive && totalMass > 0) {
        leaderboard.push({
          id: p.id,
          name: p.name,
          avatarId: p.avatarId,
          customAvatarUrl: p.customAvatarUrl ?? null,
          mass: totalMass,
          isBot: p.isBot || undefined,
        });
      }
    }

    const leftPlayerIds: string[] = [];
    for (const prevId of Array.from(tracker.sentProfileSignatures.keys())) {
      if (!activePlayerIds.has(prevId)) {
        tracker.sentProfileSignatures.delete(prevId);
        leftPlayerIds.push(prevId);
      }
    }

    // 2. Viewport food diffs via spatial hash grid (12× faster than scanning full 1,350-food map!)
    this.ensureFoodGridFresh();
    const visibleFoodIds = new Set<number>();
    const foodsAdded: RiftCompactFoodTuple[] = [];
    this.forEachFoodInRect(cx - padX, cx + padX, cy - padY, cy + padY, (f) => {
      if (Math.abs(f.x - cx) > padX || Math.abs(f.y - cy) > padY) return;
      visibleFoodIds.add(f.id);
      if (forceFullFoods || !tracker.sentFoodIds.has(f.id)) {
        tracker.sentFoodIds.add(f.id);
        foodsAdded.push([
          f.id,
          Math.round(f.x),
          Math.round(f.y),
          Math.round(f.r),
          f.c,
          riftFoodKindToCode(f.kind),
        ]);
      }
    });
    const foodsRemoved: number[] = [];
    if (!forceFullFoods) {
      for (const prevFoodId of Array.from(tracker.sentFoodIds)) {
        if (!visibleFoodIds.has(prevFoodId)) {
          tracker.sentFoodIds.delete(prevFoodId);
          foodsRemoved.push(prevFoodId);
        }
      }
    }

    // 3. Visible AETHER blocks & throttled minimap radarHazards
    const needRadar =
      this.tickCounter - tracker.lastRadarTick >= 15 ||
      this.hazards.size !== tracker.lastRadarCount ||
      tracker.seq === 1;
    const hazards: RiftCompactHazardTuple[] = [];
    const radarHazards: Array<[number, number]> | undefined = needRadar ? [] : undefined;
    for (const h of this.hazards.values()) {
      const rx = Math.round(h.x);
      const ry = Math.round(h.y);
      if (radarHazards) radarHazards.push([rx, ry]);
      if (Math.abs(h.x - cx) <= padX + 200 && Math.abs(h.y - cy) <= padY + 200) {
        hazards.push([h.id, rx, ry, Math.round(h.r), riftHazardKindToCode(h.kind)]);
      }
    }
    if (needRadar) {
      tracker.lastRadarTick = this.tickCounter;
      tracker.lastRadarCount = this.hazards.size;
    }

    // 4. Visible ejected shards (only included when non-empty)
    const ejected: Array<[number, number, number, number, string]> = [];
    for (const e of this.ejected.values()) {
      if (Math.abs(e.x - cx) > padX || Math.abs(e.y - cy) > padY) continue;
      ejected.push([e.id, Math.round(e.x), Math.round(e.y), Math.round(e.r), e.color]);
    }

    // 5. Visual shockwave events in viewport
    const events = this.pendingEvents.filter(
      (ev) => Math.abs(ev.x - cx) <= padX && Math.abs(ev.y - cy) <= padY
    );

    const delta: RiftDeltaPacket = {
      t: Date.now(),
      seq: tracker.seq,
      hc: this.getHumanCount(),
      p: pTuples,
      h: hazards,
    };
    if (forceFullFoods) delta.ff = 1;
    if (foodsAdded.length > 0) delta.fa = foodsAdded;
    if (foodsRemoved.length > 0) delta.fr = foodsRemoved;
    if (ejected.length > 0) delta.e = ejected;
    if (events.length > 0) delta.ev = events;
    if (changedProfiles.length > 0) delta.pr = changedProfiles;
    if (leftPlayerIds.length > 0) delta.pl = leftPlayerIds;
    if (leaderboard) {
      leaderboard.sort((a, b) => b.mass - a.mass);
      delta.lb = leaderboard.slice(0, 6);
      tracker.lastLeaderboardTick = this.tickCounter;
    }
    if (radarHazards) {
      delta.rh = radarHazards;
    }

    const hasCriticalEvent =
      events.length > 0 || changedProfiles.length > 0 || leftPlayerIds.length > 0;
    return { delta, hasCriticalEvent };
  }

  public getSnapshot(consumeEvents = true): RiftStateSnapshot {
    const players: RiftPlayerPacket[] = [];
    const leaderboard: RiftLeaderboardEntry[] = [];

    for (const p of this.players.values()) {
      const serialized = this.serializePlayer(p);
      players.push(serialized);
      if (p.alive && serialized.totalMass > 0) {
        leaderboard.push({
          id: p.id,
          name: p.name,
          avatarId: p.avatarId,
          customAvatarUrl: p.customAvatarUrl ?? null,
          mass: serialized.totalMass,
          isBot: p.isBot || undefined,
        });
      }
    }

    leaderboard.sort((a, b) => b.mass - a.mass);

    const events = this.pendingEvents;
    if (consumeEvents) {
      this.pendingEvents = [];
    }

    const foods: RiftFoodPacket[] = [];
    for (const f of this.foods.values()) {
      const pkt: RiftFoodPacket = {
        id: f.id,
        x: Math.round(f.x),
        y: Math.round(f.y),
        r: Math.round(f.r),
        c: f.c,
      };
      if (f.kind !== 'normal') pkt.k = f.kind;
      foods.push(pkt);
    }

    return {
      t: Date.now(),
      width: this.width,
      height: this.height,
      humanCount: this.getHumanCount(),
      players,
      foods,
      hazards: Array.from(this.hazards.values(), (h) => {
        const pkt: RiftHazardPacket = {
          id: h.id,
          x: Math.round(h.x),
          y: Math.round(h.y),
          r: Math.round(h.r),
        };
        if (h.kind === 'mother') pkt.k = 'mother';
        return pkt;
      }),
      ejected: Array.from(this.ejected.values(), (e) => ({
        id: e.id,
        x: Math.round(e.x),
        y: Math.round(e.y),
        r: Math.round(e.r),
        c: e.color,
      })),
      radarHazards: Array.from(this.hazards.values(), (h) => [Math.round(h.x), Math.round(h.y)]),
      leaderboard: leaderboard.slice(0, 6),
      events,
    };
  }

  private serializePlayer(p: InternalPlayer): RiftPlayerPacket {
    const totalMass = Math.round(p.cells.reduce((sum, c) => sum + c.mass, 0));
    const { tier, progress } = computeRiftGameTier(p.gameXp);
    const speedBoostMs = Math.max(0, (p.speedBoostUntilTick - this.tickCounter) * RIFT_TICK_MS);
    const blindMs = Math.max(0, (p.blindUntilTick - this.tickCounter) * RIFT_TICK_MS);
    const slowMs = Math.max(0, (p.slowUntilTick - this.tickCounter) * RIFT_TICK_MS);
    return {
      id: p.id,
      name: p.name,
      avatarId: p.avatarId,
      customAvatarUrl: p.customAvatarUrl ?? null,
      color: p.color,
      isBot: p.isBot || undefined,
      isNotri: p.isNotri || undefined,
      isNotriPro: p.isNotriPro || undefined,
      notriStyle: p.notriStyle,
      alive: p.alive,
      totalMass,
      peakMass: Math.round(Math.max(p.peakMass, totalMass)),
      gameXp: Math.round(p.gameXp),
      gameTier: tier,
      gameTierProgress: Number(progress.toFixed(3)),
      speedBoostMs: speedBoostMs > 0 ? speedBoostMs : undefined,
      blindMs: blindMs > 0 ? blindMs : undefined,
      slowMs: slowMs > 0 ? slowMs : undefined,
      eatenByName: p.eatenByName,
      cells: p.cells.map((c) => ({
        id: c.id,
        x: Math.round(c.x * 10) / 10,
        y: Math.round(c.y * 10) / 10,
        r: Math.round(c.r * 10) / 10,
        m: Math.round(c.mass),
        rm: c.canRemerge ? 1 : 0,
      })),
    };
  }

  private pushEvent(
    kind: RiftVisualEvent['kind'],
    x: number,
    y: number,
    r: number,
    playerId: string
  ): void {
    if (this.pendingEvents.length > 32) return;
    this.pendingEvents.push({
      id: this.nextEventId++,
      kind,
      x: Math.round(x),
      y: Math.round(y),
      r: Math.round(r),
      playerId,
    });
  }

  private pickUnusedPlanetTemplate(excludeAvatarId?: string): (typeof PLANET_BOT_POOL)[number] {
    const usedAvatars = new Set<string>();
    for (const p of this.players.values()) {
      if (p.isBot) usedAvatars.add(p.avatarId);
    }
    if (excludeAvatarId) usedAvatars.add(excludeAvatarId);

    const unused = PLANET_BOT_POOL.filter((tpl) => !usedAvatars.has(tpl.avatarId));
    if (unused.length > 0) {
      return unused[Math.floor(Math.random() * unused.length)];
    }
    const diff = PLANET_BOT_POOL.filter((tpl) => tpl.avatarId !== excludeAvatarId);
    const pool = diff.length > 0 ? diff : PLANET_BOT_POOL;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  private rerollPlanetBotIdentity(bot: InternalPlayer): void {
    const nextPlanet = this.pickUnusedPlanetTemplate(bot.avatarId);
    bot.name = nextPlanet.name;
    bot.avatarId = nextPlanet.avatarId;
    bot.color = nextPlanet.color;
  }

  private reconcileBots(): void {
    const humans = this.getHumanCount();
    const desiredBots = resolveDesiredBotCount(humans);
    const activeBots = Array.from(this.players.values()).filter((p) => p.isBot);

    if (activeBots.length > desiredBots) {
      const toRemove = activeBots.slice(desiredBots);
      for (const bot of toRemove) {
        for (const c of bot.cells) c.removed = true;
        this.players.delete(bot.id);
        this.botCoopPlans.delete(bot.id);
      }
      return;
    }

    for (const slotId of BOT_SLOT_IDS) {
      if (this.getBotCount() >= desiredBots) break;
      if (this.players.has(slotId)) continue;
      const planet = this.pickUnusedPlanetTemplate();
      const bot: InternalPlayer = {
        id: slotId,
        name: planet.name,
        avatarId: planet.avatarId,
        customAvatarUrl: null,
        color: planet.color,
        isBot: true,
        mouseX: this.width / 2,
        mouseY: this.height / 2,
        lastEjectTick: -999,
        alive: true,
        eatenByName: null,
        gameXp: 0,
        peakMass: 0,
        kills: 0,
        deaths: 0,
        joinedAtMs: Date.now(),
        speedBoostUntilTick: 0,
        blindUntilTick: 0,
        slowUntilTick: 0,
        respawnAtTick: 0,
        botDecisionTick: 0,
        cells: [],
      };
      this.players.set(bot.id, bot);
      const botStartMass = 10 + Math.random() * 28;
      this.spawnPlayerCells(bot, Math.sqrt(botStartMass * 100));
    }
  }

  /**
   * Steers a bot cleanly toward `(goalX, goalY)` while actively dodging:
   * - 0.5% `blind` dark-crimson debuff items (NEVER touches them)
   * - AETHER blocks whenever `lead.r >= triggerR` (unless small & sheltering inside)
   * - Arena walls / corners during evasion so bots never corner themselves
   */
  private steerBotSafely(
    bot: InternalPlayer,
    lead: InternalCell,
    goalX: number,
    goalY: number,
    options: {
      allowInsideAether: boolean;
      blindItems: InternalFood[];
      avoidWalls?: boolean;
    }
  ): void {
    let dirX = goalX - lead.x;
    let dirY = goalY - lead.y;
    const goalDist = Math.hypot(dirX, dirY);
    if (goalDist > 0.5) {
      dirX /= goalDist;
      dirY /= goalDist;
    } else {
      dirX = 0;
      dirY = 0;
    }

    // 1. Strict avoidance of 0.5% dark-crimson blind items
    for (let i = 0; i < options.blindItems.length; i += 1) {
      const b = options.blindItems[i];
      const dx = lead.x - b.x;
      const dy = lead.y - b.y;
      const safeDist = lead.r + b.r + 74;
      if (Math.abs(dx) > safeDist || Math.abs(dy) > safeDist) continue;
      const d = Math.hypot(dx, dy);
      if (d < safeDist) {
        const nx = d > 0.1 ? dx / d : 1;
        const ny = d > 0.1 ? dy / d : 0;
        const urgency = ((safeDist - d) / safeDist) * 2.8;
        // Push radially away + tangential slide around the blind hazard
        const cross = nx * dirY - ny * dirX;
        const sign = cross >= 0 ? 1 : -1;
        dirX += nx * urgency + -ny * sign * urgency * 0.65;
        dirY += ny * urgency + nx * sign * urgency * 0.65;
      }
    }

    // 2. AETHER block collision avoidance for medium/large bots (r >= triggerR)
    if (!options.allowInsideAether) {
      for (const hz of this.hazards.values()) {
        if (hz.removed) continue;
        const dx = lead.x - hz.x;
        const dy = lead.y - hz.y;
        const safeDist = lead.r + hz.r + 92;
        if (Math.abs(dx) > safeDist || Math.abs(dy) > safeDist) continue;
        const d = Math.hypot(dx, dy);
        if (d < safeDist) {
          const nx = d > 0.1 ? dx / d : 1;
          const ny = d > 0.1 ? dy / d : 0;
          const urgency = ((safeDist - d) / safeDist) * 3.1;
          const cross = nx * dirY - ny * dirX;
          const sign = cross >= 0 ? 1 : -1;
          dirX += nx * urgency + -ny * sign * urgency * 0.7;
          dirY += ny * urgency + nx * sign * urgency * 0.7;
        }
      }
    }

    // 3. Anti-corner / wall repulsion when fleeing so bots slide along borders instead of trapping themselves
    if (options.avoidWalls) {
      const wallMargin = Math.max(220, lead.r * 2.6);
      if (lead.x < wallMargin) dirX += ((wallMargin - lead.x) / wallMargin) * 1.9;
      if (lead.x > this.width - wallMargin) {
        dirX -= ((lead.x - (this.width - wallMargin)) / wallMargin) * 1.9;
      }
      if (lead.y < wallMargin) dirY += ((wallMargin - lead.y) / wallMargin) * 1.9;
      if (lead.y > this.height - wallMargin) {
        dirY -= ((lead.y - (this.height - wallMargin)) / wallMargin) * 1.9;
      }
    }

    const finalMag = Math.hypot(dirX, dirY);
    const reach = Math.max(120, Math.min(480, goalDist > 120 ? goalDist : 320));
    if (finalMag > 0.01) {
      bot.mouseX = Math.max(40, Math.min(this.width - 40, lead.x + (dirX / finalMag) * reach));
      bot.mouseY = Math.max(40, Math.min(this.height - 40, lead.y + (dirY / finalMag) * reach));
    } else {
      bot.mouseX = Math.max(40, Math.min(this.width - 40, goalX));
      bot.mouseY = Math.max(40, Math.min(this.height - 40, goalY));
    }
  }

  private getLargestCell(player: InternalPlayer): InternalCell | null {
    if (player.cells.length === 0) return null;
    let best = player.cells[0];
    for (let i = 1; i < player.cells.length; i += 1) {
      if (player.cells[i].r > best.r) best = player.cells[i];
    }
    return best;
  }

  private isPositionThreatenedForBot(
    botId: string,
    botRadius: number,
    x: number,
    y: number,
    extraMargin = 180
  ): boolean {
    for (const other of this.players.values()) {
      if (!other.alive || other.id === botId) continue;
      for (const oc of other.cells) {
        if (oc.r < botRadius * RIFT_AGAR_CONFIG.eatSizeRatio) continue;
        const limit = oc.r + extraMargin;
        if (Math.abs(oc.x - x) > limit || Math.abs(oc.y - y) > limit) continue;
        if (Math.hypot(oc.x - x, oc.y - y) < limit) return true;
      }
    }
    return false;
  }

  /**
   * Executes an aggressive Agar.io Space split-lunge when half-mass cleanly eats the target
   * and no AETHER block or larger predator sits directly on the landing spot.
   */
  private tryBotSplitKill(
    bot: InternalPlayer,
    lead: InternalCell,
    targetCell: InternalCell,
    triggerR: number,
    eatRatio: number
  ): boolean {
    if (bot.cells.length > 4) return false;
    if (lead.r < RIFT_AGAR_CONFIG.playerMinSplitRadius) return false;
    const halfSplitR = Math.sqrt(lead.size * 0.5);
    if (halfSplitR < targetCell.r * eatRatio * 1.03) return false;

    const dist = Math.hypot(targetCell.x - lead.x, targetCell.y - lead.y);
    const maxLunge = lead.r * 4.2 + 150;
    if (dist < lead.r * 1.05 || dist > maxLunge) return false;

    // Don't split-suicide into a larger predator camping right on the target
    if (this.isPositionThreatenedForBot(bot.id, halfSplitR, targetCell.x, targetCell.y, 160)) {
      return false;
    }

    // Ensure no AETHER block sits along the lunge line if the split half would pop on it
    if (halfSplitR >= triggerR) {
      const midX = (lead.x + targetCell.x) * 0.5;
      const midY = (lead.y + targetCell.y) * 0.5;
      for (const hz of this.hazards.values()) {
        if (
          Math.hypot(hz.x - targetCell.x, hz.y - targetCell.y) < hz.r + halfSplitR + 18 ||
          Math.hypot(hz.x - midX, hz.y - midY) < hz.r + halfSplitR + 18
        ) {
          return false;
        }
      }
    }

    bot.mouseX = targetCell.x;
    bot.mouseY = targetCell.y;
    return this.splitPlayer(bot.id);
  }

  /**
   * Aggressive Tactical Multi-Bot AI Coordinator (runs every 4 ticks ≈ 132ms):
   * 1. Smart Survival ("đánh không lại mới chạy"): Only flees genuine threats it can't beat,
   *    hiding INSIDE AETHER (small) or BEHIND AETHER (medium/large).
   * 2. Co-op Pack Hunting: Pairs similar-sized bots into `chase` + `cut-left`/`cut-right` pincers
   *    with eager Space split-finishes.
   * 3. Aggressive Solo Brawling: Actively hunts edible humans & other bots up to 950px and
   *    eagerly uses Space split-kills whenever in lunge range!
   * 4. Omniscient Item Racing: Knows exact global coordinates of all `speed` (5%) & `+10% EXP` (1%)
   *    items while strictly dodging harmful `blind` (0.5%) items.
   * 5. Continuous Resource Gathering: Never idles; farms ejected mass and food clusters.
   */
  private stepBots(): void {
    const aliveBots: InternalPlayer[] = [];
    const aliveHumans: InternalPlayer[] = [];
    for (const p of this.players.values()) {
      if (!p.alive || p.cells.length === 0) continue;
      if (p.isBot) aliveBots.push(p);
      else aliveHumans.push(p);
    }
    if (aliveBots.length === 0) {
      this.botCoopPlans.clear();
      return;
    }

    // Coordinated 4-tick cadence (~132ms) keeps CPU < 0.25ms while ensuring synchronized pack maneuvers
    const anyDue = aliveBots.some((b) => this.tickCounter >= b.botDecisionTick);
    if (!anyDue) return;
    for (const b of aliveBots) {
      b.botDecisionTick = this.tickCounter + 4;
    }

    // O(1) indexed scan over ONLY special items (speed / exp / blind / slow), never all 1,350 foods!
    const beneficialItems: InternalFood[] = [];
    const blindItems: InternalFood[] = [];
    for (const food of this.specialFoods.values()) {
      if (food.removed) continue;
      if (food.kind === 'speed' || food.kind === 'exp') {
        beneficialItems.push(food);
      } else if (food.kind === 'blind' || food.kind === 'slow') {
        blindItems.push(food);
      }
    }

    const triggerR = RIFT_HAZARD_MIN_RADIUS * RIFT_HAZARD_TRIGGER_RATIO;
    const eatRatio = RIFT_AGAR_CONFIG.eatSizeRatio;

    // Pass 1: Analyze immediate predators for every bot (Survival always overrides hunting/farming!)
    interface ThreatInfo {
      predator: InternalCell;
      dist: number;
      dx: number;
      dy: number;
    }
    const botLeadMap = new Map<string, InternalCell>();
    const botThreats = new Map<string, ThreatInfo[]>();
    const botCautionNearby = new Set<string>();
    const fleeingBotIds = new Set<string>();

    for (const bot of aliveBots) {
      const lead = this.getLargestCell(bot)!;
      botLeadMap.set(bot.id, lead);
      const threats: ThreatInfo[] = [];

      for (const other of this.players.values()) {
        if (!other.alive || other.id === bot.id) continue;
        for (const oc of other.cells) {
          // Only flee predators that actually overpower our main body (or are dangerously close to a split piece)
          let threatenedCell: InternalCell | null = null;
          if (oc.r >= lead.r * eatRatio) {
            threatenedCell = lead;
          } else {
            for (const bc of bot.cells) {
              if (oc.r >= bc.r * eatRatio && Math.hypot(oc.x - bc.x, oc.y - bc.y) < 280) {
                threatenedCell = bc;
                break;
              }
            }
          }
          if (!threatenedCell) continue;

          const dx = oc.x - threatenedCell.x;
          const dy = oc.y - threatenedCell.y;
          // Huge split-capable predators trigger earlier evasion; slightly bigger rivals only trigger close up
          const canSplitThreat = oc.r >= threatenedCell.r * 1.48;
          const threatScanR = canSplitThreat ? 430 + oc.r * 1.15 : 310 + oc.r * 0.72;
          const cautionScanR = threatScanR + 280;
          if (Math.abs(dx) > cautionScanR || Math.abs(dy) > cautionScanR) continue;
          const dist = Math.hypot(dx, dy);
          if (dist < threatScanR) {
            threats.push({ predator: oc, dist, dx, dy });
          } else if (dist < cautionScanR) {
            botCautionNearby.add(bot.id);
          }
        }
      }

      if (threats.length > 0) {
        threats.sort((a, b) => a.dist - b.dist);
        botThreats.set(bot.id, threats);
        fleeingBotIds.add(bot.id);
      }
    }

    // Pass 2: Co-op Pincer Coordinator — pair similar-sized available bots to trap isolated edible players!
    this.botCoopPlans.clear();
    const availableBots = aliveBots.filter((b) => !fleeingBotIds.has(b.id));
    const assignedCoopBots = new Set<string>();

    // Candidate isolated prey: prioritize human players first, then isolated bots
    const preyCandidates: InternalPlayer[] = [...aliveHumans, ...aliveBots];
    for (const target of preyCandidates) {
      if (availableBots.length - assignedCoopBots.size < 2) break;
      const tc = this.getLargestCell(target);
      if (!tc) continue;

      // Collect nearby available bots that can eat `target`
      const eligible = availableBots
        .filter((b) => {
          if (b.id === target.id || assignedCoopBots.has(b.id)) return false;
          const bl = botLeadMap.get(b.id)!;
          if (bl.r < tc.r * eatRatio) return false;
          const d = Math.hypot(bl.x - tc.x, bl.y - tc.y);
          return d <= 1550;
        })
        .sort((a, b) => {
          const al = botLeadMap.get(a.id)!;
          const bl = botLeadMap.get(b.id)!;
          return Math.hypot(al.x - tc.x, al.y - tc.y) - Math.hypot(bl.x - tc.x, bl.y - tc.y);
        });

      if (eligible.length < 2) continue;

      // Form a pack of 2-3 bots with similar size (`0.60x .. 1.65x` radius) so they truly co-op
      let bestPack: InternalPlayer[] = [];
      for (let i = 0; i < eligible.length; i += 1) {
        const anchor = eligible[i];
        const anchorR = botLeadMap.get(anchor.id)!.r;
        const group = [anchor];
        for (let j = 0; j < eligible.length && group.length < 3; j += 1) {
          if (i === j) continue;
          const candR = botLeadMap.get(eligible[j].id)!.r;
          const ratio = Math.max(anchorR, candR) / Math.max(1, Math.min(anchorR, candR));
          if (ratio <= 1.65) {
            group.push(eligible[j]);
          }
        }
        if (group.length >= 2 && group.length > bestPack.length) {
          bestPack = group;
        }
      }
      if (bestPack.length < 2) continue;

      // Verify target is truly isolated ("đi lẻ"): no external larger predator guarding within 560px
      const packIds = new Set(bestPack.map((b) => b.id));
      const minPackR = Math.min(...bestPack.map((b) => botLeadMap.get(b.id)!.r));
      let hasGuardian = false;
      for (const other of this.players.values()) {
        if (!other.alive || other.id === target.id || packIds.has(other.id)) continue;
        for (const oc of other.cells) {
          if (oc.r >= minPackR * eatRatio && Math.hypot(oc.x - tc.x, oc.y - tc.y) < 560) {
            hasGuardian = true;
            break;
          }
        }
        if (hasGuardian) break;
      }
      if (hasGuardian) continue;

      // Compute target's escape heading `(hx, hy)` to place cutoff pincer points ahead of it
      let hx = target.mouseX - tc.x;
      let hy = target.mouseY - tc.y;
      const hMag = Math.hypot(hx, hy);
      if (hMag > 10) {
        hx /= hMag;
        hy /= hMag;
      } else {
        // Fallback: escape vector points away from pack centroid
        let cx = 0;
        let cy = 0;
        for (const member of bestPack) {
          const ml = botLeadMap.get(member.id)!;
          cx += ml.x;
          cy += ml.y;
        }
        cx /= bestPack.length;
        cy /= bestPack.length;
        const ex = tc.x - cx;
        const ey = tc.y - cy;
        const em = Math.hypot(ex, ey);
        hx = em > 1 ? ex / em : 1;
        hy = em > 1 ? ey / em : 0;
      }

      const avgBotR =
        bestPack.reduce((sum, b) => sum + botLeadMap.get(b.id)!.r, 0) / bestPack.length;
      const avgDist =
        bestPack.reduce((sum, b) => {
          const bl = botLeadMap.get(b.id)!;
          return sum + Math.hypot(bl.x - tc.x, bl.y - tc.y);
        }, 0) / bestPack.length;

      const leadDist = Math.max(150, Math.min(380, avgDist * 0.42));
      const flankDist = Math.max(120, Math.min(280, tc.r + avgBotR * 1.3));

      const chasePt = {
        x: Math.max(80, Math.min(this.width - 80, tc.x + hx * 35)),
        y: Math.max(80, Math.min(this.height - 80, tc.y + hy * 35)),
      };
      const cutLeftPt = {
        x: Math.max(80, Math.min(this.width - 80, tc.x + hx * leadDist - hy * flankDist)),
        y: Math.max(80, Math.min(this.height - 80, tc.y + hy * leadDist + hx * flankDist)),
      };
      const cutRightPt = {
        x: Math.max(80, Math.min(this.width - 80, tc.x + hx * leadDist + hy * flankDist)),
        y: Math.max(80, Math.min(this.height - 80, tc.y + hy * leadDist - hx * flankDist)),
      };

      // Assign the bot positioned most behind the prey to 'chase', and partner(s) to cut off escape flanks!
      const sortedByBehind = [...bestPack].sort((a, b) => {
        const al = botLeadMap.get(a.id)!;
        const bl = botLeadMap.get(b.id)!;
        const projA = (al.x - tc.x) * hx + (al.y - tc.y) * hy;
        const projB = (bl.x - tc.x) * hx + (bl.y - tc.y) * hy;
        return projA - projB;
      });

      const chaser = sortedByBehind[0];
      assignedCoopBots.add(chaser.id);
      this.botCoopPlans.set(chaser.id, {
        botId: chaser.id,
        targetId: target.id,
        role: 'chase',
        aimX: chasePt.x,
        aimY: chasePt.y,
      });

      const flankers = sortedByBehind.slice(1);
      if (flankers.length === 1) {
        const fl = flankers[0];
        const flLead = botLeadMap.get(fl.id)!;
        const dLeft = Math.hypot(flLead.x - cutLeftPt.x, flLead.y - cutLeftPt.y);
        const dRight = Math.hypot(flLead.x - cutRightPt.x, flLead.y - cutRightPt.y);
        const pickLeft = dLeft <= dRight;
        assignedCoopBots.add(fl.id);
        this.botCoopPlans.set(fl.id, {
          botId: fl.id,
          targetId: target.id,
          role: pickLeft ? 'cut-left' : 'cut-right',
          aimX: pickLeft ? cutLeftPt.x : cutRightPt.x,
          aimY: pickLeft ? cutLeftPt.y : cutRightPt.y,
        });
      } else if (flankers.length >= 2) {
        const f0 = botLeadMap.get(flankers[0].id)!;
        const f1 = botLeadMap.get(flankers[1].id)!;
        const costDirect =
          Math.hypot(f0.x - cutLeftPt.x, f0.y - cutLeftPt.y) +
          Math.hypot(f1.x - cutRightPt.x, f1.y - cutRightPt.y);
        const costSwap =
          Math.hypot(f0.x - cutRightPt.x, f0.y - cutRightPt.y) +
          Math.hypot(f1.x - cutLeftPt.x, f1.y - cutLeftPt.y);
        const leftBot = costDirect <= costSwap ? flankers[0] : flankers[1];
        const rightBot = costDirect <= costSwap ? flankers[1] : flankers[0];
        assignedCoopBots.add(leftBot.id);
        assignedCoopBots.add(rightBot.id);
        this.botCoopPlans.set(leftBot.id, {
          botId: leftBot.id,
          targetId: target.id,
          role: 'cut-left',
          aimX: cutLeftPt.x,
          aimY: cutLeftPt.y,
        });
        this.botCoopPlans.set(rightBot.id, {
          botId: rightBot.id,
          targetId: target.id,
          role: 'cut-right',
          aimX: cutRightPt.x,
          aimY: cutRightPt.y,
        });
      }
    }

    // Pass 3: Execute individual tactical decision per bot
    const claimedBeneficialItemIds = new Set<number>();

    for (const bot of aliveBots) {
      const lead = botLeadMap.get(bot.id)!;
      const canHideInsideAether = lead.r < triggerR;
      const threats = botThreats.get(bot.id);

      // PRIORITY 1: Active predator nearby -> Flee immediately, preferring AETHER shelter (inside or behind)!
      if (threats && threats.length > 0) {
        const primaryThreat = threats[0];
        let fleeX = 0;
        let fleeY = 0;
        for (const th of threats) {
          const scanR = 560 + th.predator.r * 1.45;
          const weight = Math.max(0.2, (scanR - th.dist) / scanR) * (1 + th.predator.r / 120);
          fleeX -= (th.dx / Math.max(1, th.dist)) * weight;
          fleeY -= (th.dy / Math.max(1, th.dist)) * weight;
        }
        const fMag = Math.hypot(fleeX, fleeY) || 1;
        fleeX /= fMag;
        fleeY /= fMag;

        // 1a. Try hiding INSIDE (small bot) or BEHIND (medium/large bot) a nearby safe AETHER block
        let bestShelter: { x: number; y: number; score: number; inside: boolean } | null = null;
        for (const hz of this.hazards.values()) {
          if (hz.removed) continue;
          const distBotHz = Math.hypot(hz.x - lead.x, hz.y - lead.y);
          if (distBotHz > 680) continue;

          if (canHideInsideAether) {
            // Small bot can physically enter the AETHER block to hide!
            const distPredHz = Math.hypot(hz.x - primaryThreat.predator.x, hz.y - primaryThreat.predator.y);
            if (distPredHz < distBotHz * 0.82 && distBotHz > hz.r) continue;
            // Tuck slightly toward the far side inside the AETHER core away from predator
            const awayX = (hz.x - primaryThreat.predator.x) / Math.max(1, distPredHz);
            const awayY = (hz.y - primaryThreat.predator.y) / Math.max(1, distPredHz);
            const hideX = hz.x + awayX * Math.min(18, hz.r * 0.25);
            const hideY = hz.y + awayY * Math.min(18, hz.r * 0.25);
            const score = distBotHz - distPredHz * 0.35;
            if (!bestShelter || score < bestShelter.score) {
              bestShelter = { x: hideX, y: hideY, score, inside: true };
            }
          } else {
            // Medium/Large bot uses the AETHER block as a tactical shield ("núp sau AETHER")
            const predToHzX = hz.x - primaryThreat.predator.x;
            const predToHzY = hz.y - primaryThreat.predator.y;
            const distPredHz = Math.hypot(predToHzX, predToHzY);
            if (distPredHz < 20) continue;
            const ux = predToHzX / distPredHz;
            const uy = predToHzY / distPredHz;
            const shieldDist = hz.r + lead.r + 42;
            const shieldX = hz.x + ux * shieldDist;
            const shieldY = hz.y + uy * shieldDist;
            if (
              shieldX < 140 ||
              shieldX > this.width - 140 ||
              shieldY < 140 ||
              shieldY > this.height - 140
            ) {
              continue;
            }
            const distBotShield = Math.hypot(shieldX - lead.x, shieldY - lead.y);
            const distPredShield = Math.hypot(
              shieldX - primaryThreat.predator.x,
              shieldY - primaryThreat.predator.y
            );
            if (distBotShield > 540 || distPredShield < distBotShield * 0.9) continue;
            const score = distBotShield - distPredShield * 0.25;
            if (!bestShelter || score < bestShelter.score) {
              bestShelter = { x: shieldX, y: shieldY, score, inside: false };
            }
          }
        }

        if (bestShelter) {
          this.steerBotSafely(bot, lead, bestShelter.x, bestShelter.y, {
            allowInsideAether: bestShelter.inside,
            blindItems,
            avoidWalls: !bestShelter.inside,
          });
          continue;
        }

        // 1b. Opportunistic speed boost grab if right along safe escape cone
        let escapeSpeedItem: InternalFood | null = null;
        for (const item of beneficialItems) {
          if (item.kind !== 'speed') continue;
          const ix = item.x - lead.x;
          const iy = item.y - lead.y;
          const idist = Math.hypot(ix, iy);
          if (idist > 280) continue;
          const dot = (ix / Math.max(1, idist)) * fleeX + (iy / Math.max(1, idist)) * fleeY;
          if (dot > 0.45 && !this.isPositionThreatenedForBot(bot.id, lead.r, item.x, item.y, 140)) {
            escapeSpeedItem = item;
            break;
          }
        }
        if (escapeSpeedItem) {
          this.steerBotSafely(bot, lead, escapeSpeedItem.x, escapeSpeedItem.y, {
            allowInsideAether: canHideInsideAether,
            blindItems,
            avoidWalls: true,
          });
          continue;
        }

        // 1c. Open-field smart evasion with wall/corner anti-trap steering
        this.steerBotSafely(bot, lead, lead.x + fleeX * 440, lead.y + fleeY * 440, {
          allowInsideAether: canHideInsideAether,
          blindItems,
          avoidWalls: true,
        });
        continue;
      }

      // PRIORITY 2: Execute Co-op Pack Pincer / Cutoff Plan (`chặn đường khép góc`)
      const coopPlan = this.botCoopPlans.get(bot.id);
      if (coopPlan) {
        const target = this.players.get(coopPlan.targetId);
        const tc = target && target.alive ? this.getLargestCell(target) : null;
        if (tc) {
          const distToPrey = Math.hypot(tc.x - lead.x, tc.y - lead.y);
          // Once within close capture range, close directly onto the trapped prey!
          const aimX = distToPrey < lead.r * 2.1 ? tc.x : coopPlan.aimX;
          const aimY = distToPrey < lead.r * 2.1 ? tc.y : coopPlan.aimY;
          this.steerBotSafely(bot, lead, aimX, aimY, {
            allowInsideAether: canHideInsideAether,
            blindItems,
          });

          // Eager tactical split-finish on the cornered prey!
          this.tryBotSplitKill(bot, lead, tc, triggerR, eatRatio);
          continue;
        }
      }

      // PRIORITY 3: Aggressive Solo Brawling & Hunting (chases edible humans & bots up to 950px + eager Space split-kills!)
      let bestPrey: InternalCell | null = null;
      let bestPreyScore = Infinity;
      for (const other of this.players.values()) {
        if (!other.alive || other.id === bot.id) continue;
        for (const oc of other.cells) {
          if (lead.r < oc.r * eatRatio) continue;
          const dx = oc.x - lead.x;
          const dy = oc.y - lead.y;
          if (Math.abs(dx) > 950 || Math.abs(dy) > 950) continue;
          const d = Math.hypot(dx, dy);
          if (d > 950) continue;
          if (this.isPositionThreatenedForBot(bot.id, lead.r, oc.x, oc.y, 160)) continue;
          // Prioritize human players strongly, plus meaty targets worth brawling
          const humanMult = other.isBot ? 1.0 : 0.65;
          const score = d * humanMult - oc.r * 1.8;
          if (score < bestPreyScore) {
            bestPreyScore = score;
            bestPrey = oc;
          }
        }
      }
      if (bestPrey) {
        this.steerBotSafely(bot, lead, bestPrey.x, bestPrey.y, {
          allowInsideAether: canHideInsideAether,
          blindItems,
        });
        this.tryBotSplitKill(bot, lead, bestPrey, triggerR, eatRatio);
        continue;
      }

      // PRIORITY 4: Global Omniscient Beneficial Item Racing (`speed` 5% & `+10% EXP` 1%, NEVER `blind`)
      let bestItem: InternalFood | null = null;
      let bestItemScore = Infinity;
      for (let i = 0; i < beneficialItems.length; i += 1) {
        const item = beneficialItems[i];
        if (claimedBeneficialItemIds.has(item.id) && beneficialItems.length > 1) continue;
        if (this.isPositionThreatenedForBot(bot.id, lead.r, item.x, item.y, 180)) continue;

        const botDist = Math.hypot(item.x - lead.x, item.y - lead.y);
        let nearestHumanDist = Infinity;
        for (let h = 0; h < aliveHumans.length; h += 1) {
          const hc = this.getLargestCell(aliveHumans[h]);
          if (!hc) continue;
          const hd = Math.hypot(item.x - hc.x, item.y - hc.y);
          if (hd < nearestHumanDist) nearestHumanDist = hd;
        }

        let score = botDist * (item.kind === 'exp' ? 0.62 : 0.72);
        if (nearestHumanDist < 2400 && botDist <= nearestHumanDist * 1.2) {
          score *= 0.45;
        }
        if (score < bestItemScore) {
          bestItemScore = score;
          bestItem = item;
        }
      }

      if (bestItem) {
        claimedBeneficialItemIds.add(bestItem.id);
        this.steerBotSafely(bot, lead, bestItem.x, bestItem.y, {
          allowInsideAether: canHideInsideAether,
          blindItems,
        });
        continue;
      }

      // PRIORITY 4: Relentless Resource Gathering (ejected mass + safe food clusters near AETHER cover)
      let bestResourceX: number | null = null;
      let bestResourceY: number | null = null;
      let bestResourceScore = Infinity;

      // 4a. High-mass loose ejected shards first
      for (const shard of this.ejected.values()) {
        if (shard.removed || lead.r < shard.r * eatRatio) continue;
        const d = Math.hypot(shard.x - lead.x, shard.y - lead.y);
        if (d > 1100) continue;
        if (this.isPositionThreatenedForBot(bot.id, lead.r, shard.x, shard.y, 180)) continue;
        const score = d * 0.45;
        if (score < bestResourceScore) {
          bestResourceScore = score;
          bestResourceX = shard.x;
          bestResourceY = shard.y;
        }
      }

      // 4b. Normal food shards via spatial hash grid (preferring shards near AETHER shelter when caution predators exist)
      const preferAetherCover = botCautionNearby.has(bot.id);
      this.forEachFoodInRect(
        lead.x - 1800,
        lead.x + 1800,
        lead.y - 1800,
        lead.y + 1800,
        (food) => {
          if (food.kind !== 'normal') return;
          const d = Math.hypot(food.x - lead.x, food.y - lead.y);
          let score = d - food.r * 3;
          if (preferAetherCover) {
            for (const hz of this.hazards.values()) {
              if (Math.abs(hz.x - food.x) < 280 && Math.abs(hz.y - food.y) < 280) {
                score *= 0.78;
                break;
              }
            }
          }
          if (score < bestResourceScore) {
            bestResourceScore = score;
            bestResourceX = food.x;
            bestResourceY = food.y;
          }
        }
      );

      // 4c. Global fallback so bots NEVER idle even if local zone was swept clean
      if (bestResourceX === null || bestResourceY === null) {
        let nearestGlobalDist = Infinity;
        for (const food of this.foods.values()) {
          if (food.removed || food.kind === 'blind' || food.kind === 'slow') continue;
          const d = Math.hypot(food.x - lead.x, food.y - lead.y);
          if (d < nearestGlobalDist) {
            nearestGlobalDist = d;
            bestResourceX = food.x;
            bestResourceY = food.y;
          }
        }
      }

      if (bestResourceX !== null && bestResourceY !== null) {
        this.steerBotSafely(bot, lead, bestResourceX, bestResourceY, {
          allowInsideAether: canHideInsideAether,
          blindItems,
        });
      } else {
        this.steerBotSafely(bot, lead, this.width / 2, this.height / 2, {
          allowInsideAether: canHideInsideAether,
          blindItems,
        });
      }
    }
  }

  private spawnPlayerCells(player: InternalPlayer, overrideRadius?: number): void {
    for (const c of player.cells) c.removed = true;
    player.cells = [];
    const startMass = resolveRiftStartMass({
      isNotri: player.isNotri,
      isNotriPro: player.isNotriPro,
    });
    const startRadius = overrideRadius ?? Math.sqrt(startMass * 100);
    const pos = this.findSafeSpawnPos(startRadius);
    const cell: InternalCell = {
      id: this.nextNodeId++,
      ownerId: player.id,
      x: pos.x,
      y: pos.y,
      r: startRadius,
      size: startRadius * startRadius,
      mass: (startRadius * startRadius) / 100,
      tickOfBirth: this.tickCounter,
      canRemerge: false,
      isMoving: false,
      boostDistance: 0,
      boostDirX: 1,
      boostDirY: 0,
      removed: false,
    };
    player.cells.push(cell);
    player.alive = true;
    player.mouseX = pos.x;
    player.mouseY = pos.y;
    player.peakMass = Math.max(player.peakMass, cell.mass);
  }

  private findSafeSpawnPos(radius: number): { x: number; y: number } {
    const pad = Math.max(160, radius + 60);
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const x = pad + Math.random() * (this.width - pad * 2);
      const y = pad + Math.random() * (this.height - pad * 2);
      let blocked = false;
      for (const hz of this.hazards.values()) {
        if (Math.hypot(x - hz.x, y - hz.y) < hz.r + radius + 60) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        for (const p of this.players.values()) {
          if (!p.alive) continue;
          for (const c of p.cells) {
            if (Math.hypot(x - c.x, y - c.y) < c.r + radius + 160) {
              blocked = true;
              break;
            }
          }
          if (blocked) break;
        }
      }
      if (!blocked) return { x, y };
    }
    return {
      x: pad + Math.random() * (this.width - pad * 2),
      y: pad + Math.random() * (this.height - pad * 2),
    };
  }

  private spawnFood(forcedKind?: RiftFoodKind, posOverride?: { x: number; y: number }): InternalFood {
    const pad = 54;
    const x = posOverride
      ? Math.max(pad, Math.min(this.width - pad, posOverride.x))
      : pad + Math.random() * (this.width - pad * 2);
    const y = posOverride
      ? Math.max(pad, Math.min(this.height - pad, posOverride.y))
      : pad + Math.random() * (this.height - pad * 2);
    const kind = forcedKind ?? rollRiftFoodKind();
    const r =
      kind === 'normal'
        ? RIFT_AGAR_CONFIG.foodMinRadius +
          Math.random() * (RIFT_AGAR_CONFIG.foodMaxRadius - RIFT_AGAR_CONFIG.foodMinRadius)
        : kind === 'speed'
        ? 22
        : kind === 'slow'
        ? 22
        : kind === 'exp'
        ? 24
        : 22;
    const shard: InternalFood = {
      id: this.nextNodeId++,
      x,
      y,
      r,
      size: r * r,
      c: Math.floor(Math.random() * 6),
      kind,
      removed: false,
    };
    this.foods.set(shard.id, shard);
    this.indexFood(shard);
    return shard;
  }

  private resolveNextHazardKind(): RiftHazardKind {
    const targetTotal = this.getTargetHazardAmount();
    const targetMothers = Math.max(2, Math.round(targetTotal * RIFT_AGAR_CONFIG.motherHazardRatio));
    let currentMothers = 0;
    for (const h of this.hazards.values()) {
      if (!h.removed && h.kind === 'mother') currentMothers += 1;
    }
    return currentMothers < targetMothers ? 'mother' : 'aether';
  }

  private spawnHazard(forcedKind?: RiftHazardKind): void {
    const r = RIFT_AGAR_CONFIG.hazardMinRadius;
    const pos = this.findSafeSpawnPos(r);
    const kind = forcedKind ?? this.resolveNextHazardKind();
    const hz: InternalHazard = {
      id: this.nextNodeId++,
      x: pos.x,
      y: pos.y,
      r,
      size: r * r,
      kind,
      isMoving: false,
      boostDistance: 0,
      boostDirX: 1,
      boostDirY: 0,
      removed: false,
    };
    this.hazards.set(hz.id, hz);
  }

  private emitMotherCellFoods(): void {
    const maxArenaFoods = this.getTargetFoodAmount() + RIFT_AGAR_CONFIG.motherGlobalFoodMaxBonus;
    if (this.foods.size >= maxArenaFoods) return;

    for (const hz of this.hazards.values()) {
      if (hz.removed || hz.kind !== 'mother') continue;
      if (this.foods.size >= maxArenaFoods) break;

      const scanR = hz.r + 170;
      let nearbyCount = 0;
      this.forEachFoodInRect(
        hz.x - scanR,
        hz.x + scanR,
        hz.y - scanR,
        hz.y + scanR,
        (f) => {
          const dx = f.x - hz.x;
          const dy = f.y - hz.y;
          if (dx * dx + dy * dy <= scanR * scanR) {
            nearbyCount += 1;
          }
        }
      );

      if (nearbyCount >= RIFT_AGAR_CONFIG.motherLocalFoodCap) continue;

      // Spawn 2 normal-only energy blocks around the pink mother cell (strictly NO special item effects!)
      const burst = Math.min(2, RIFT_AGAR_CONFIG.motherLocalFoodCap - nearbyCount);
      for (let i = 0; i < burst; i += 1) {
        if (this.foods.size >= maxArenaFoods) break;
        const angle = Math.random() * Math.PI * 2;
        const dist = hz.r + 16 + Math.random() * 68;
        this.spawnFood('normal', {
          x: hz.x + Math.cos(angle) * dist,
          y: hz.y + Math.sin(angle) * dist,
        });
      }
    }
  }

  private shootHazard(parent: InternalHazard, angle: number): void {
    const r = RIFT_AGAR_CONFIG.hazardMinRadius;
    const hz: InternalHazard = {
      id: this.nextNodeId++,
      x: parent.x,
      y: parent.y,
      r,
      size: r * r,
      kind: parent.kind,
      isMoving: true,
      boostDistance: RIFT_AGAR_CONFIG.hazardShootVelocity,
      boostDirX: Math.cos(angle),
      boostDirY: Math.sin(angle),
      removed: false,
    };
    this.hazards.set(hz.id, hz);
  }

  private movePlayerCell(cell: InternalCell, player: InternalPlayer): void {
    const dx = player.mouseX - cell.x;
    const dy = player.mouseY - cell.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.5) {
      let speed = 2.2 * Math.pow(cell.r, -0.439) * RIFT_TICK_MS * RIFT_AGAR_CONFIG.playerSpeedMultiplier;
      if (player.isBot) speed *= 0.94;
      if (this.tickCounter < player.speedBoostUntilTick) {
        speed *= RIFT_AGAR_CONFIG.speedBoostMultiplier;
      }
      if (this.tickCounter < player.slowUntilTick) {
        speed *= RIFT_AGAR_CONFIG.slowMultiplier;
      }
      const factor = Math.min(dist, speed) / dist;
      cell.x += dx * factor;
      cell.y += dy * factor;
      this.clampCellToArena(cell);
    }

    const baseTicks = Math.max(RIFT_AGAR_CONFIG.playerRecombineBaseSec, cell.r * 0.2) * RIFT_TICKS_PER_SEC;
    cell.canRemerge = this.tickCounter - cell.tickOfBirth >= baseTicks;
  }

  private applyBoost(entity: {
    x: number;
    y: number;
    r: number;
    isMoving: boolean;
    boostDistance: number;
    boostDirX: number;
    boostDirY: number;
  }): void {
    if (!entity.isMoving || entity.boostDistance < 1) {
      entity.boostDistance = 0;
      entity.isMoving = false;
      return;
    }
    const speed = entity.boostDistance / 10.5;
    entity.boostDistance -= speed;
    entity.x += entity.boostDirX * speed;
    entity.y += entity.boostDirY * speed;

    const halfR = entity.r / 2;
    if (entity.x < halfR || entity.x > this.width - halfR) {
      entity.boostDirX *= -1;
      entity.x = Math.max(halfR, Math.min(this.width - halfR, entity.x));
    }
    if (entity.y < halfR || entity.y > this.height - halfR) {
      entity.boostDirY *= -1;
      entity.y = Math.max(halfR, Math.min(this.height - halfR, entity.y));
    }
  }

  private clampCellToArena(cell: InternalCell): void {
    const halfR = cell.r / 2;
    cell.x = Math.max(halfR, Math.min(this.width - halfR, cell.x));
    cell.y = Math.max(halfR, Math.min(this.height - halfR, cell.y));
  }

  private applyDecay(cell: InternalCell): void {
    if (cell.r <= RIFT_AGAR_CONFIG.playerMinRadius) return;
    const decay = 1 - RIFT_AGAR_CONFIG.playerDecayRate;
    setCellRadius(cell, Math.max(RIFT_AGAR_CONFIG.playerMinRadius, Math.sqrt(cell.size * decay)));
  }

  private checkAutoSplit(cell: InternalCell, player: InternalPlayer): void {
    if (cell.r < RIFT_AGAR_CONFIG.playerMaxRadius) return;
    if (player.cells.length >= RIFT_AGAR_CONFIG.playerMaxCells) {
      setCellRadius(cell, RIFT_AGAR_CONFIG.playerMaxRadius);
      return;
    }
    const angle = Math.random() * Math.PI * 2;
    this.splitSingleCell(player, cell, angle, cell.mass * 0.5);
  }

  private splitSingleCell(
    player: InternalPlayer,
    parent: InternalCell,
    angle: number,
    splitMass: number
  ): boolean {
    const childR = Math.sqrt(splitMass * 100);
    const remainSq = parent.size - childR * childR;
    if (remainSq <= 0) return false;
    const parentNextR = Math.sqrt(remainSq);
    if (!Number.isFinite(parentNextR) || parentNextR < RIFT_AGAR_CONFIG.playerMinRadius) {
      return false;
    }

    setCellRadius(parent, parentNextR);
    const child: InternalCell = {
      id: this.nextNodeId++,
      ownerId: player.id,
      x: parent.x,
      y: parent.y,
      r: childR,
      size: childR * childR,
      mass: splitMass,
      tickOfBirth: this.tickCounter,
      canRemerge: false,
      isMoving: true,
      boostDistance: RIFT_AGAR_CONFIG.splitVelocity,
      boostDirX: Math.cos(angle),
      boostDirY: Math.sin(angle),
      removed: false,
    };
    player.cells.push(child);
    return true;
  }

  private explodeCellFromHazard(player: InternalPlayer, cell: InternalCell): void {
    let cellsLeft = RIFT_AGAR_CONFIG.playerMaxCells - player.cells.length;
    if (cellsLeft <= 0) return;

    const splitMin = (RIFT_AGAR_CONFIG.hazardMaxPoppedRadius ** 2) / 100;
    const cellMass = cell.mass;
    const splits: number[] = [];

    if (cellMass / cellsLeft < splitMin) {
      let splitCount = 2;
      let splitMass = cellMass / splitCount;
      while (splitMass > splitMin && splitCount * 2 < cellsLeft) {
        splitCount *= 2;
        splitMass = cellMass / splitCount;
      }
      splitMass = cellMass / (splitCount + 1);
      for (let i = 0; i < splitCount; i += 1) {
        splits.push(splitMass);
      }
    } else {
      let splitMass = cellMass / 2;
      let massLeft = cellMass / 2;
      while (cellsLeft > 1) {
        cellsLeft -= 1;
        if (massLeft / cellsLeft < splitMin) {
          splitMass = massLeft / cellsLeft;
          for (let i = 0; i < cellsLeft; i += 1) {
            splits.push(splitMass);
          }
          cellsLeft = 0;
          break;
        }
        while (splitMass >= massLeft && cellsLeft > 0) {
          splitMass /= 2;
        }
        splits.push(splitMass);
        massLeft -= splitMass;
      }
    }

    for (let i = 0; i < splits.length; i += 1) {
      if (player.cells.length >= RIFT_AGAR_CONFIG.playerMaxCells) break;
      const angle = ((Math.PI * 2) / Math.max(1, splits.length)) * i + Math.random() * 0.4;
      this.splitSingleCell(player, cell, angle, splits[i]);
    }
  }
}
