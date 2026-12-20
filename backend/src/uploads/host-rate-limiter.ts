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
 * Spaces out downloads per source host across all workers (e.g. 2/s to upload.wikimedia.org),
 * so a bulk import doesn't hammer one museum's server and get us blocked.
 */
@Injectable()
export class HostRateLimiter implements OnApplicationShutdown {
  private readonly intervalMs: number;
  private readonly redis: Redis;

  constructor(config: ConfigService<Env, true>) {
    const perSecond = config.get('IMAGE_HOST_RATE_PER_SEC', { infer: true });
    this.intervalMs = perSecond > 0 ? Math.ceil(1000 / perSecond) : 0;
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
    const intervalMs = options.intervalMs ?? this.intervalMs;
    if (intervalMs === 0) return 0;
    const scope = options.scope ? `${options.scope}:` : '';
    const key = `${KEY_PREFIX}:${scope}${host.toLowerCase()}`;
    return Number(await this.redis.eval(RESERVE_SLOT, 1, key, intervalMs));
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.redis.status !== 'wait') await this.redis.quit();
  }
}
