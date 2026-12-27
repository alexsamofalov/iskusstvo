import { Module } from '@nestjs/common';
import { documentImport } from './document.definition.js';
import { DocumentResolver } from './graphql/document.resolver.js';
import { ReadingTimeService } from './reading-time.js';

/** Producer side: the queue entry point. Used by the API, the CLI and the worker. */
export const DocumentModule = documentImport.Module;

/** Consumer: only loaded by the worker process. */
export const DocumentWorkerModule = documentImport.WorkerModule;

/** GraphQL API for book files. */
@Module({
  imports: [DocumentModule],
  providers: [DocumentResolver],
})
export class DocumentGraphqlModule {}

/** Counting the words of stored book files (CLI). */
@Module({
  providers: [ReadingTimeService],
  exports: [ReadingTimeService],
})
export class ReadingTimeModule {}
