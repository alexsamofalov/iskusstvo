import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import { InjectDisk, type StorageDisk } from '@nestjs/storage';
import type { Queue } from 'bullmq';
import { sql } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../db/db.module.js';
import { IMAGE_IMPORT_QUEUE } from '../images/images.constants.js';
import { PUBLIC_DISK } from '../storage/storage.config.js';

export const CHECK_TIMEOUT_MS = 2000;

export type DependencyName = 'postgres' | 'redis' | 's3';

/**
 * Cheap round trips to each backing service, each bounded by a timeout, for readiness probes.
 * Shared by the API (/health/ready) and the worker's health port.
 */
@Injectable()
export class DependencyChecks {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    @InjectQueue(IMAGE_IMPORT_QUEUE) private readonly queue: Queue,
    @InjectDisk(PUBLIC_DISK) private readonly disk: StorageDisk,
  ) {}

  readonly checks: Record<DependencyName, () => Promise<unknown>> = {
    postgres: () => this.db.execute(sql`SELECT 1`),
    redis: () => this.queue.getJobCounts('waiting'),
    // A missing key is fine (false); a network or auth error throws.
    s3: () => this.disk.exists('.health'),
  };

  /** @throws when the dependency is unreachable or slower than CHECK_TIMEOUT_MS */
  run(name: DependencyName, timeoutMs = CHECK_TIMEOUT_MS): Promise<unknown> {
    return withTimeout(
      this.checks[name](),
      timeoutMs,
      `${name} did not answer within ${timeoutMs} ms`,
    );
  }
}

export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
