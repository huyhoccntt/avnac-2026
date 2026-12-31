import { ANVA_CONFIG } from '../src/config/anvaConfig.ts';

export interface SpamConsumeResult {
  allowed: boolean;
  cooldownUntil: number;
  remainingMs: number;
  triggeredNow: boolean;
}

interface SpamBucket {
  timestamps: number[];
  cooldownUntil: number;
}

export class SlidingWindowCooldownLimiter {
  private readonly maxActions: number;
  private readonly windowMs: number;
  private readonly cooldownMs: number;
  private readonly buckets = new Map<string, SpamBucket>();

  constructor(options?: { maxActions?: number; windowMs?: number; cooldownMs?: number }) {
    this.maxActions = options?.maxActions ?? ANVA_CONFIG.security.spamMaxActions;
    this.windowMs = options?.windowMs ?? ANVA_CONFIG.security.spamWindowMs;
    this.cooldownMs = options?.cooldownMs ?? ANVA_CONFIG.security.spamCooldownMs;
  }

  consume(key: string, now = Date.now()): SpamConsumeResult {
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [], cooldownUntil: 0 };
      this.buckets.set(key, bucket);
    }

    if (bucket.cooldownUntil > now) {
      return {
        allowed: false,
        cooldownUntil: bucket.cooldownUntil,
        remainingMs: bucket.cooldownUntil - now,
        triggeredNow: false,
      };
    }

    const cutoff = now - this.windowMs;
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= this.maxActions) {
      bucket.cooldownUntil = now + this.cooldownMs;
      bucket.timestamps = [];
      return {
        allowed: false,
        cooldownUntil: bucket.cooldownUntil,
        remainingMs: this.cooldownMs,
        triggeredNow: true,
      };
    }

    bucket.timestamps.push(now);
    return {
      allowed: true,
      cooldownUntil: 0,
      remainingMs: 0,
      triggeredNow: false,
    };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }

  cleanup(now = Date.now()): void {
    const cutoff = now - this.windowMs;
    for (const [key, bucket] of this.buckets.entries()) {
      const hasRecent = bucket.timestamps.some((ts) => ts > cutoff);
      if (!hasRecent && bucket.cooldownUntil <= now) {
        this.buckets.delete(key);
      }
    }
  }
}

export interface AttemptLimitStatus {
  blocked: boolean;
  remainingAttempts: number;
  retryAfterSec: number;
}

interface AttemptBucket {
  count: number;
  resetAt: number;
}

export class FixedWindowAttemptLimiter {
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly buckets = new Map<string, AttemptBucket>();

  constructor(options?: { maxAttempts?: number; windowMs?: number }) {
    this.maxAttempts = options?.maxAttempts ?? ANVA_CONFIG.security.roomPasswordMaxAttempts;
    this.windowMs = options?.windowMs ?? ANVA_CONFIG.security.roomPasswordWindowMs;
  }

  check(key: string, now = Date.now()): AttemptLimitStatus {
    const bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      if (bucket) this.buckets.delete(key);
      return {
        blocked: false,
        remainingAttempts: this.maxAttempts,
        retryAfterSec: 0,
      };
    }

    if (bucket.count >= this.maxAttempts) {
      return {
        blocked: true,
        remainingAttempts: 0,
        retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
      };
    }

    return {
      blocked: false,
      remainingAttempts: Math.max(0, this.maxAttempts - bucket.count),
      retryAfterSec: 0,
    };
  }

  recordFailure(key: string, now = Date.now()): AttemptLimitStatus {
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 1, resetAt: now + this.windowMs };
      this.buckets.set(key, bucket);
    } else {
      bucket.count += 1;
    }

    if (bucket.count >= this.maxAttempts) {
      return {
        blocked: true,
        remainingAttempts: 0,
        retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
      };
    }

    return {
      blocked: false,
      remainingAttempts: Math.max(0, this.maxAttempts - bucket.count),
      retryAfterSec: 0,
    };
  }

  recordSuccess(key: string): void {
    this.buckets.delete(key);
  }

  cleanup(now = Date.now()): void {
    for (const [key, bucket] of this.buckets.entries()) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
  }
}
