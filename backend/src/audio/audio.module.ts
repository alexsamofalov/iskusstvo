import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import {
  UploadsModule,
  UploadsWorkerModule,
} from '../uploads/uploads.module.js';
import { AudioDownloader } from './audio-downloader.js';
import { AudioImportProcessor } from './audio-import.processor.js';
import { AudioImportRequestedHandler } from './audio-import-requested.handler.js';
import { AUDIO_IMPORT_QUEUE } from './audio.constants.js';
import { AudioRepository } from './audio.repository.js';
import { AudioService } from './audio.service.js';
import { AudioResolver } from './graphql/audio.resolver.js';

const DAY_S = 24 * 60 * 60;

/** Producer side: the queue entry point. Used by the API, the CLI and the worker. */
@Module({
  imports: [
    UploadsModule, // StorageSource: recognizes files in our bucket's raw/ area
    BullModule.registerQueueAsync({
      name: AUDIO_IMPORT_QUEUE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        defaultJobOptions: {
          attempts: config.get('AUDIO_IMPORT_ATTEMPTS', { infer: true }),
          backoff: {
            type: 'exponential',
            delay: config.get('AUDIO_IMPORT_BACKOFF_MS', { infer: true }),
          },
          removeOnComplete: { age: DAY_S, count: 1000 },
          removeOnFail: { age: 7 * DAY_S },
        },
      }),
    }),
  ],
  providers: [AudioRepository, AudioService, AudioImportRequestedHandler],
  exports: [AudioService, AudioRepository, BullModule],
})
export class AudioModule {}

/** GraphQL API for audio files. */
@Module({
  imports: [AudioModule],
  providers: [AudioResolver],
})
export class AudioGraphqlModule {}

/** Consumer: only loaded by the worker process. */
@Module({
  // UploadsWorkerModule: one politeness budget per source host, shared with images.
  imports: [AudioModule, UploadsModule, UploadsWorkerModule],
  providers: [AudioDownloader, AudioImportProcessor],
})
export class AudioWorkerModule {}
