import crypto from 'node:crypto';
import { ANVA_CONFIG } from '../src/config/anvaConfig.ts';

export interface AntiBotConfig {
  afkTimeoutMs: number;
  probationAfkTimeoutMs: number;
  afkWarningBeforeMs: number;
  maxConcurrentSocketsPerIp: number;
  maxJoinsPerWindow: number;
  joinRateWindowMs: number;
  minIdleDisconnectStrikeMs: number;
  powChallengeStrikeThreshold: number;
  powDifficultyHexZeroes: number;
  banStrikeThreshold: number;
  banDurationsMs: readonly number[];
  strikeDecayMs: number;
}

export function getDefaultAntiBotConfig(overrides?: Partial<AntiBotConfig>): AntiBotConfig {
  return {
    afkTimeoutMs: overrides?.afkTimeoutMs ?? ANVA_CONFIG.security.afkTimeoutMs,
    probationAfkTimeoutMs: overrides?.probationAfkTimeoutMs ?? ANVA_CONFIG.security.probationAfkTimeoutMs,
    afkWarningBeforeMs: overrides?.afkWarningBeforeMs ?? ANVA_CONFIG.security.afkWarningBeforeMs,
    maxConcurrentSocketsPerIp:
      overrides?.maxConcurrentSocketsPerIp ?? ANVA_CONFIG.security.maxConcurrentSocketsPerIp,
    maxJoinsPerWindow: overrides?.maxJoinsPerWindow ?? ANVA_CONFIG.security.maxJoinsPerWindow,
    joinRateWindowMs: overrides?.joinRateWindowMs ?? ANVA_CONFIG.security.joinRateWindowMs,
    minIdleDisconnectStrikeMs: overrides?.minIdleDisconnectStrikeMs ?? 30_000,
    powChallengeStrikeThreshold: overrides?.powChallengeStrikeThreshold ?? 2,
    powDifficultyHexZeroes: overrides?.powDifficultyHexZeroes ?? 3,
    banStrikeThreshold: overrides?.banStrikeThreshold ?? 3,
    banDurationsMs: overrides?.banDurationsMs ?? [5 * 60_000, 15 * 60_000, 60 * 60_000],
    strikeDecayMs: overrides?.strikeDecayMs ?? 2 * 60 * 60_000,
  };
}

interface IpReputationEntry {
  idleStrikes: number;
  banLevel: number;
  blockedUntil: number;
  lastUpdatedAt: number;
  joinTimestamps: number[];
  activeSockets: Set<string>;
}

interface PendingPowChallenge {
  nonce: string;
  difficulty: number;
  expiresAt: number;
}

export interface JoinAdmissionDecision {
  allowed: boolean;
  reason?: 'ip_banned' | 'rate_limited' | 'concurrent_limit' | 'pow_required' | 'pow_invalid';
  retryAfterSec?: number;
  challenge?: { nonce: string; difficulty: number };
  probation?: boolean;
  strikes: number;
}

export function verifyPowSolution(nonce: string, solution: string, difficulty: number): boolean {
  if (!nonce || typeof solution !== 'string' || solution.length === 0 || solution.length > 64) {
    return false;
  }
  const safeDiff = Math.max(1, Math.min(6, Math.floor(difficulty)));
  const digest = crypto.createHash('sha256').update(`${nonce}:${solution}`).digest('hex');
  return digest.startsWith('0'.repeat(safeDiff));
}

export function solvePowChallenge(nonce: string, difficulty: number, maxAttempts = 500_000): string | null {
  const prefix = '0'.repeat(Math.max(1, Math.min(6, Math.floor(difficulty))));
  for (let i = 0; i < maxAttempts; i += 1) {
    const candidate = i.toString(36);
    const digest = crypto.createHash('sha256').update(`${nonce}:${candidate}`).digest('hex');
    if (digest.startsWith(prefix)) return candidate;
  }
  return null;
}

export class AntiIdleBotGuard {
  private readonly cfg: AntiBotConfig;
  private readonly ipTable = new Map<string, IpReputationEntry>();
  private readonly challenges = new Map<string, PendingPowChallenge>();

  constructor(overrides?: Partial<AntiBotConfig>) {
    this.cfg = getDefaultAntiBotConfig(overrides);
  }

  public getConfig(): AntiBotConfig {
    return this.cfg;
  }

  private getOrCreateIp(ip: string, nowMs: number): IpReputationEntry {
    const cleanIp = (ip || 'unknown').trim() || 'unknown';
    let entry = this.ipTable.get(cleanIp);
    if (!entry) {
      entry = {
        idleStrikes: 0,
        banLevel: 0,
        blockedUntil: 0,
        lastUpdatedAt: nowMs,
        joinTimestamps: [],
        activeSockets: new Set(),
      };
      this.ipTable.set(cleanIp, entry);
      return entry;
    }
    if (
      entry.idleStrikes > 0 &&
      entry.blockedUntil <= nowMs &&
      nowMs - entry.lastUpdatedAt >= this.cfg.strikeDecayMs
    ) {
      entry.idleStrikes = 0;
      entry.banLevel = 0;
    }
    return entry;
  }

  public registerSocketConnect(ip: string, socketId: string, nowMs = Date.now()): {
    allowed: boolean;
    activeCount: number;
  } {
    const entry = this.getOrCreateIp(ip, nowMs);
    if (
      !entry.activeSockets.has(socketId) &&
      entry.activeSockets.size >= this.cfg.maxConcurrentSocketsPerIp
    ) {
      return { allowed: false, activeCount: entry.activeSockets.size };
    }
    entry.activeSockets.add(socketId);
    return { allowed: true, activeCount: entry.activeSockets.size };
  }

  public unregisterSocket(ip: string, socketId: string): void {
    const entry = this.ipTable.get((ip || 'unknown').trim() || 'unknown');
    if (entry) {
      entry.activeSockets.delete(socketId);
    }
    this.challenges.delete(socketId);
  }

  public evaluateRoomJoin(
    ip: string,
    socketId: string,
    powSolution?: string,
    nowMs = Date.now()
  ): JoinAdmissionDecision {
    const entry = this.getOrCreateIp(ip, nowMs);

    if (entry.blockedUntil > nowMs) {
      return {
        allowed: false,
        reason: 'ip_banned',
        retryAfterSec: Math.max(1, Math.ceil((entry.blockedUntil - nowMs) / 1000)),
        strikes: entry.idleStrikes,
      };
    }

    const cutoff = nowMs - this.cfg.joinRateWindowMs;
    entry.joinTimestamps = entry.joinTimestamps.filter((ts) => ts > cutoff);
    if (entry.joinTimestamps.length >= this.cfg.maxJoinsPerWindow) {
      const oldest = entry.joinTimestamps[0] ?? nowMs;
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldest + this.cfg.joinRateWindowMs - nowMs) / 1000)
      );
      return {
        allowed: false,
        reason: 'rate_limited',
        retryAfterSec,
        strikes: entry.idleStrikes,
      };
    }

    if (entry.idleStrikes >= this.cfg.powChallengeStrikeThreshold) {
      const pending = this.challenges.get(socketId);
      if (!pending || pending.expiresAt <= nowMs) {
        const nextChallenge: PendingPowChallenge = {
          nonce: crypto.randomBytes(12).toString('hex'),
          difficulty: this.cfg.powDifficultyHexZeroes,
          expiresAt: nowMs + 60_000,
        };
        this.challenges.set(socketId, nextChallenge);
        return {
          allowed: false,
          reason: 'pow_required',
          challenge: { nonce: nextChallenge.nonce, difficulty: nextChallenge.difficulty },
          strikes: entry.idleStrikes,
        };
      }

      if (!powSolution || !verifyPowSolution(pending.nonce, powSolution, pending.difficulty)) {
        return {
          allowed: false,
          reason: 'pow_invalid',
          challenge: { nonce: pending.nonce, difficulty: pending.difficulty },
          strikes: entry.idleStrikes,
        };
      }

      this.challenges.delete(socketId);
    }

    entry.joinTimestamps.push(nowMs);
    entry.lastUpdatedAt = nowMs;

    return {
      allowed: true,
      probation: entry.idleStrikes >= 1,
      strikes: entry.idleStrikes,
    };
  }

  public getEffectiveAfkTimeoutMs(ip: string, realActionCount: number, nowMs = Date.now()): number {
    if (realActionCount > 0) return this.cfg.afkTimeoutMs;
    const entry = this.getOrCreateIp(ip, nowMs);
    if (entry.idleStrikes >= 1) {
      return Math.min(this.cfg.afkTimeoutMs, this.cfg.probationAfkTimeoutMs);
    }
    return this.cfg.afkTimeoutMs;
  }

  public recordGenuineActivity(ip: string, realActionCount: number, nowMs = Date.now()): void {
    const entry = this.getOrCreateIp(ip, nowMs);
    entry.lastUpdatedAt = nowMs;
    if (realActionCount >= 2 && entry.idleStrikes > 0) {
      entry.idleStrikes = Math.max(0, entry.idleStrikes - 1);
      if (entry.idleStrikes === 0) {
        entry.banLevel = 0;
      }
    }
  }

  public recordIdleViolation(
    ip: string,
    realActionCount: number,
    connectedDurationMs: number,
    wasAfkKick: boolean,
    nowMs = Date.now()
  ): { strikes: number; bannedUntil: number | null } {
    if (realActionCount > 0) {
      return { strikes: this.getOrCreateIp(ip, nowMs).idleStrikes, bannedUntil: null };
    }
    if (!wasAfkKick && connectedDurationMs < this.cfg.minIdleDisconnectStrikeMs) {
      return { strikes: this.getOrCreateIp(ip, nowMs).idleStrikes, bannedUntil: null };
    }

    const entry = this.getOrCreateIp(ip, nowMs);
    entry.idleStrikes += 1;
    entry.lastUpdatedAt = nowMs;

    if (entry.idleStrikes >= this.cfg.banStrikeThreshold) {
      const idx = Math.min(entry.banLevel, this.cfg.banDurationsMs.length - 1);
      const duration = this.cfg.banDurationsMs[idx] ?? 5 * 60_000;
      entry.blockedUntil = nowMs + duration;
      entry.banLevel += 1;
      return { strikes: entry.idleStrikes, bannedUntil: entry.blockedUntil };
    }

    return { strikes: entry.idleStrikes, bannedUntil: null };
  }

  public getIpSnapshot(ip: string, nowMs = Date.now()): {
    idleStrikes: number;
    blockedUntil: number;
    activeSocketCount: number;
  } {
    const entry = this.getOrCreateIp(ip, nowMs);
    return {
      idleStrikes: entry.idleStrikes,
      blockedUntil: entry.blockedUntil,
      activeSocketCount: entry.activeSockets.size,
    };
  }
}
