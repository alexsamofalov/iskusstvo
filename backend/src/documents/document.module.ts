import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import {
  UploadsModule,
  UploadsWorkerModule,
} from '../uploads/uploads.module.js';
import { DocumentDownloader } from './document-downloader.js';
import { DocumentImportProcessor } from './document-import.processor.js';
import { DocumentImportRequestedHandler } from './document-import-requested.handler.js';
import { DOCUMENT_IMPORT_QUEUE } from './document.constants.js';
import { DocumentRepository } from './document.repository.js';
import { DocumentService } from './document.service.js';
import { DocumentResolver } from './graphql/document.resolver.js';

const DAY_S = 24 * 60 * 60;

/** Producer side: the queue entry point. Used by the API, the CLI and the worker. */
@Module({
  imports: [
    UploadsModule, // StorageSource: recognizes files in our bucket's raw/ area
    BullModule.registerQueueAsync({
      name: DOCUMENT_IMPORT_QUEUE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        defaultJobOptions: {
          attempts: config.get('DOCUMENT_IMPORT_ATTEMPTS', { infer: true }),
          backoff: {
            type: 'exponential',
            delay: config.get('DOCUMENT_IMPORT_BACKOFF_MS', { infer: true }),
          },
          removeOnComplete: { age: DAY_S, count: 1000 },
          removeOnFail: { age: 7 * DAY_S },
        },
      }),
    }),
  ],
  providers: [
    DocumentRepository,
    DocumentService,
    DocumentImportRequestedHandler,
  ],
  exports: [DocumentService, DocumentRepository, BullModule],
})
export class DocumentModule {}

/** GraphQL API for document files. */
@Module({
  imports: [DocumentModule],
  providers: [DocumentResolver],
})
export class DocumentGraphqlModule {}

/** Consumer: only loaded by the worker process. */
@Module({
  // UploadsWorkerModule: one politeness budget per source host, shared with images.
  imports: [DocumentModule, UploadsModule, UploadsWorkerModule],
  providers: [DocumentDownloader, DocumentImportProcessor],
})
export class DocumentWorkerModule {}
