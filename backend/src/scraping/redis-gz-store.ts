import type { OnApplicationShutdown } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import type { Env } from '../config/env.js';
import { redisConnectionFromUrl } from '../config/redis.js';

/**
 * A value built from a large download (an open-data index), kept gzipped in Redis for some
 * days, so every worker builds it once, not per job. A subclass names the key.
 */
export abstract class RedisGzStore<T> implements OnApplicationShutdown {
  private readonly redis: Redis;

  protected constructor(
    config: ConfigService<Env, true>,
    private readonly key: string,
    private readonly ttlDays: number,
  ) {
    this.redis = new Redis({
      ...redisConnectionFromUrl(config.get('REDIS_URL', { infer: true })),
      lazyConnect: true,
      maxRetriesPerRequest: 3,
    });
  }

  async load(): Promise<T | undefined> {
    const data = await this.redis.getBuffer(this.key);
    if (!data) return undefined;
    return JSON.parse((await promisify(gunzip)(data)).toString('utf8')) as T;
  }

  async save(value: T): Promise<void> {
    const data = await promisify(gzip)(JSON.stringify(value));
    await this.redis.set(this.key, data, 'EX', this.ttlDays * 24 * 60 * 60);
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.redis.status !== 'wait') await this.redis.quit();
  }
}
