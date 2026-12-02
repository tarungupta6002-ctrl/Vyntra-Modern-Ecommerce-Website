import { NextResponse } from 'next/server';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { apiError } from './api-response';

/**
 * ==============================================================================
 * VYNTRA RATE LIMITER & ABUSE PROTECTION
 * ==============================================================================
 *
 * Protects against brute-force attacks, endpoint spam, and rapid duplicate submissions.
 *
 * With UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN set, counts live in Upstash Redis, so every
 * server instance shares one count (needed on serverless hosting such as Vercel).
 *
 * Without them (local development), or if Upstash cannot be reached, it falls back to a per-process
 * in-memory sliding window, so the site never goes down because of the limiter.
 */

interface RateLimitRecord {
  timestamps: number[];
}

const rateLimitStore = new Map<string, RateLimitRecord>();

// Automatic garbage collection: clean stale entries every 3 minutes
if (typeof setInterval !== 'undefined') {
  setInterval(() => {
    const now = Date.now();
    rateLimitStore.forEach((record: RateLimitRecord, key: string) => {
      // Remove timestamps older than 15 minutes
      record.timestamps = record.timestamps.filter((ts: number) => now - ts < 15 * 60 * 1000);
      if (record.timestamps.length === 0) {
        rateLimitStore.delete(key);
      }
    });
  }, 3 * 60 * 1000).unref?.();
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetInSeconds: number;
}

/**
 * Checks whether a given key exceeds the maximum requests in the given time window.
 * 
 * @param key Unique identifier (e.g. `ip:127.0.0.1` or `user:usr-123:checkout`)
 * @param limit Maximum allowed requests within window
 * @param windowSeconds Window length in seconds
 */
function checkLocalRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): RateLimitResult {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const cutoff = now - windowMs;

  let record = rateLimitStore.get(key);
  if (!record) {
    record = { timestamps: [] };
    rateLimitStore.set(key, record);
  }

  // Filter timestamps within current window
  record.timestamps = record.timestamps.filter((ts: number) => ts > cutoff);

  if (record.timestamps.length >= limit) {
    const oldestInWindow = record.timestamps[0] || now;
    const resetInSeconds = Math.max(1, Math.ceil((oldestInWindow + windowMs - now) / 1000));
    return {
      allowed: false,
      limit,
      remaining: 0,
      resetInSeconds,
    };
  }

  // Record this hit
  record.timestamps.push(now);
  const remaining = Math.max(0, limit - record.timestamps.length);

  return {
    allowed: true,
    limit,
    remaining,
    resetInSeconds: windowSeconds,
  };
}

// ---- Shared limiter (Upstash Redis) ----

let redisClient: Redis | null | undefined;
function getRedis(): Redis | null {
  if (redisClient !== undefined) return redisClient;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  redisClient = url && token ? new Redis({ url, token }) : null;
  return redisClient;
}

// One limiter per (limit, window) pair; the key itself says what is being limited.
const limiters = new Map<string, Ratelimit>();
function limiterFor(redis: Redis, limit: number, windowSeconds: number): Ratelimit {
  const id = `${limit}:${windowSeconds}`;
  let limiter = limiters.get(id);
  if (!limiter) {
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(limit, `${windowSeconds} s`),
      prefix: `vyntra:rl:${id}`,
      // Give up on a slow Redis quickly (see the fallback in checkRateLimit).
      timeout: 1000,
      analytics: false,
    });
    limiters.set(id, limiter);
  }
  return limiter;
}

// After Upstash fails or times out, use the local limiter for a while instead of waiting on it for every request.
const REDIS_RETRY_AFTER_MS = 30_000;
let redisDownUntil = 0;
let warnedAboutRedis = false;
function markRedisDown(reason: string) {
  redisDownUntil = Date.now() + REDIS_RETRY_AFTER_MS;
  if (!warnedAboutRedis) {
    warnedAboutRedis = true;
    console.error(`[rate-limit] Upstash ${reason}; using the in-memory limiter for ${REDIS_RETRY_AFTER_MS / 1000}s at a time.`);
  }
}

/**
 * Checks whether a given key exceeds the maximum requests in the given time window.
 *
 * @param key Unique identifier (e.g. `ip:127.0.0.1` or `user:usr-123:checkout`)
 * @param limit Maximum allowed requests within window
 * @param windowSeconds Window length in seconds
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const redis = getRedis();
  if (!redis || Date.now() < redisDownUntil) return checkLocalRateLimit(key, limit, windowSeconds);

  try {
    const res = await limiterFor(redis, limit, windowSeconds).limit(key);
    // A timeout comes back as "allowed" without counting anything: count it locally instead.
    if (res.reason === 'timeout') {
      markRedisDown('did not answer in time');
      return checkLocalRateLimit(key, limit, windowSeconds);
    }
    return {
      allowed: res.success,
      limit,
      remaining: Math.max(0, res.remaining),
      resetInSeconds: Math.max(1, Math.ceil((res.reset - Date.now()) / 1000)),
    };
  } catch (err: any) {
    // Never take the site down because the limiter is unreachable: use the local limit instead.
    markRedisDown(`unreachable (${err?.message || err})`);
    return checkLocalRateLimit(key, limit, windowSeconds);
  }
}

/**
 * Extracts a client identifier from Request headers (IP or fallback).
 */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  const realIp = request.headers.get('x-real-ip');
  if (realIp) {
    return realIp.trim();
  }
  return '127.0.0.1';
}

/**
 * Generates a standardized 429 Too Many Requests response with Retry-After header.
 */
export function rateLimitResponse(
  resetInSeconds: number,
  customMessage?: string
): NextResponse {
  const res = apiError(
    customMessage || `Too many requests. Please wait ${resetInSeconds} seconds before retrying.`,
    429,
    { retryAfterSeconds: resetInSeconds },
    'RATE_LIMIT_EXCEEDED'
  );
  res.headers.set('Retry-After', String(resetInSeconds));
  return res;
}
