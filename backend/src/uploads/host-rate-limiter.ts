import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { Env } from '../config/env.js';
import { redisConnectionFromUrl } from '../config/redis.js';

/**
 * Reserves the next free slot for a host and returns how long to wait for it (ms).
 * GCRA ("generic cell rate algorithm"): the key holds the time the host is free again.
 * Runs atomically inside Redis and uses Redis's clock, so every worker agrees.
 */
/**
 * Redis key prefix of the per-host slots. Named after the image queue for history only: it is
 * shared by every import (images, audio, book files), and renaming it would reset the slots.
 */
const KEY_PREFIX = 'image-import:host-rate';

const RESERVE_SLOT = `
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local interval = tonumber(ARGV[1])
local freeAt = tonumber(redis.call('GET', KEYS[1]) or '0')
local start = math.max(freeAt, now)
redis.call('SET', KEYS[1], start + interval, 'PX', start + interval - now + 1000)
return start - now
`;

/**
 * Pauses a host for ARGV[1] ms: the pause key (KEYS[2]) lives that long, unless a longer pause
 * is on, and the next slot (KEYS[1]) is held back until the pause ends.
 */
const PAUSE_HOST = `
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local ms = tonumber(ARGV[1])
if redis.call('PTTL', KEYS[2]) < ms then
  redis.call('SET', KEYS[2], '1', 'PX', ms)
end
local freeAt = now + ms
local slot = tonumber(redis.call('GET', KEYS[1]) or '0')
if slot < freeAt then
  redis.call('SET', KEYS[1], freeAt, 'PX', ms + 1000)
end
return 0
`;

/**
 * Spaces out downloads per source host across all workers (e.g. 2/s to upload.wikimedia.org),
 * so a bulk import doesn't hammer one museum's server and get us blocked.
 */
@Injectable()
export class HostRateLimiter implements OnApplicationShutdown {
  private readonly intervalMs: number;
  /** Hosts with their own download rate (IMAGE_HOST_RATES). */
  private readonly hostIntervalMs: Map<string, number>;
  private readonly redis: Redis;

  constructor(config: ConfigService<Env, true>) {
    const interval = (perSecond: number) =>
      perSecond > 0 ? Math.ceil(1000 / perSecond) : 0;
    this.intervalMs = interval(
      config.get('IMAGE_HOST_RATE_PER_SEC', { infer: true }),
    );
    this.hostIntervalMs = new Map(
      Object.entries(config.get('IMAGE_HOST_RATES', { infer: true }) ?? {}).map(
        ([host, perSecond]) => [host, interval(perSecond)],
      ),
    );
    this.redis = new Redis({
      ...redisConnectionFromUrl(config.get('REDIS_URL', { infer: true })),
      lazyConnect: true, // no connection at all when the limiter is off
      maxRetriesPerRequest: 3,
    });
  }

  /**
   * @param options.intervalMs another spacing than the configured download rate (an API that
   *   asks for one request a second); 0 means no limit
   * @param options.scope keeps a separate budget for the same host (API calls vs downloads)
   * @returns milliseconds until the reserved slot (0 = go now)
   */
  async reserve(
    host: string,
    options: { intervalMs?: number; scope?: string } = {},
  ): Promise<number> {
    const intervalMs =
      options.intervalMs ??
      this.hostIntervalMs.get(host.toLowerCase()) ??
      this.intervalMs;
    if (intervalMs === 0) return 0;
    return Number(
      await this.redis.eval(
        RESERVE_SLOT,
        1,
        this.keyOf(host, options.scope),
        intervalMs,
      ),
    );
  }

  /**
   * Gives a host no slot for `ms`: every worker's next download waits. For a host that
   * answered "too many requests" (HTTP 429), so the others back off too instead of each
   * hitting it again.
   */
  async pause(host: string, ms: number, scope?: string): Promise<void> {
    if (ms <= 0) return;
    const key = this.keyOf(host, scope);
    await this.redis.eval(PAUSE_HOST, 2, key, `${key}:paused`, ms);
  }

  /**
   * How long a host is still paused (ms; 0 = not paused). A download that reserved its slot
   * before the pause checks this when its slot comes, and reserves a new one if paused.
   */
  async pausedFor(host: string, scope?: string): Promise<number> {
    const ttl = await this.redis.pttl(`${this.keyOf(host, scope)}:paused`);
    return ttl > 0 ? ttl : 0;
  }

  private keyOf(host: string, scope?: string): string {
    return `${KEY_PREFIX}:${scope ? `${scope}:` : ''}${host.toLowerCase()}`;
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.redis.status !== 'wait') await this.redis.quit();
  }
}
