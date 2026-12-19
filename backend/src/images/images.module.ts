import { StorageSource } from './storage-source.js';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { ImageImportProcessor } from './image-import.processor.js';
import { HostRateLimiter } from './host-rate-limiter.js';
import { ImageDownloader } from './image-downloader.js';
import { ImageImportRequestedHandler } from './image-import-requested.handler.js';
import {
  ImageMaintenanceProcessor,
  ImageMaintenanceScheduler,
} from './image-maintenance.processor.js';
import {
  CLOCK,
  IMAGE_IMPORT_QUEUE,
  IMAGE_MAINTENANCE_QUEUE,
  systemClock,
} from './images.constants.js';
import { ImagesRepository } from './images.repository.js';
import { ImagesService } from './images.service.js';
import {
  ImageConnectionResolver,
  ImagesResolver,
} from './graphql/images.resolver.js';

const DAY_S = 24 * 60 * 60;

/** Producer side: the queue entry point. Used by the API, the CLI and the worker. */
@Module({
  imports: [
    BullModule.registerQueueAsync({
      name: IMAGE_IMPORT_QUEUE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        defaultJobOptions: {
          attempts: config.get('IMAGE_IMPORT_ATTEMPTS', { infer: true }),
          backoff: {
            type: 'exponential',
            delay: config.get('IMAGE_IMPORT_BACKOFF_MS', { infer: true }),
          },
          removeOnComplete: { age: DAY_S, count: 1000 },
          removeOnFail: { age: 7 * DAY_S },
        },
      }),
    }),
    BullModule.registerQueue({ name: IMAGE_MAINTENANCE_QUEUE }),
  ],
  providers: [
    ImagesRepository,
    ImagesService,
    StorageSource,
    // Outbox → queue: runs wherever the outbox relay is enabled (API and worker).
    ImageImportRequestedHandler,
    { provide: CLOCK, useValue: systemClock },
  ],
  exports: [ImagesService, ImagesRepository, StorageSource, BullModule],
})
export class ImagesModule {}

/** GraphQL API for images. */
@Module({
  imports: [ImagesModule],
  providers: [ImagesResolver, ImageConnectionResolver],
})
export class ImagesGraphqlModule {}

/** Consumers: only loaded by the worker process. */
@Module({
  imports: [ImagesModule],
  providers: [
    ImageDownloader,
    HostRateLimiter,
    ImageImportProcessor,
    ImageMaintenanceProcessor,
    ImageMaintenanceScheduler,
  ],
  exports: [ImageImportProcessor, HostRateLimiter],
})
export class ImagesWorkerModule {}
