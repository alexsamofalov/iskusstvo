import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job, Queue } from 'bullmq';
import type { Env } from '../config/env.js';
import {
  IMAGE_MAINTENANCE_QUEUE,
  RECOVER_STALE_JOB,
  RECOVER_STALE_SCHEDULER_ID,
} from './images.constants.js';
import { ImagesService } from './images.service.js';

/**
 * Scheduled example of "something else calling the import queue": every N minutes it
 * re-queues imports whose job was lost, and removes uploads whose file never arrived.
 * Same pattern fits any cron-like producer.
 */
@Processor(IMAGE_MAINTENANCE_QUEUE)
export class ImageMaintenanceProcessor extends WorkerHost {
  constructor(private readonly images: ImagesService) {
    super();
  }

  async process(
    job: Job,
  ): Promise<{ requeued: number; discardedUploads: number }> {
    if (job.name !== RECOVER_STALE_JOB)
      throw new Error(`Unknown maintenance job "${job.name}"`);
    return {
      requeued: await this.images.requeueStale(),
      discardedUploads: await this.images.discardAbandonedUploads(),
    };
  }
}

/**
 * Registers the repeating job. upsertJobScheduler is idempotent: every worker replica can
 * call it at startup and there is still exactly one schedule (BullMQ stores it in Redis).
 */
@Injectable()
export class ImageMaintenanceScheduler implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(IMAGE_MAINTENANCE_QUEUE) private readonly queue: Queue,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      RECOVER_STALE_SCHEDULER_ID,
      { every: this.config.get('IMAGE_MAINTENANCE_EVERY_MS', { infer: true }) },
      {
        name: RECOVER_STALE_JOB,
        opts: { removeOnComplete: { count: 50 }, removeOnFail: { count: 50 } },
      },
    );
  }
}
