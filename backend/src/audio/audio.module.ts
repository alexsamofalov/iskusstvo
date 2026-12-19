import { Module } from '@nestjs/common';
import { audioImport } from './audio.definition.js';
import { AudioResolver } from './graphql/audio.resolver.js';

/** Producer side: the queue entry point. Used by the API, the CLI and the worker. */
export const AudioModule = audioImport.Module;

/** Consumer: only loaded by the worker process. */
export const AudioWorkerModule = audioImport.WorkerModule;

/** GraphQL API for audio files. */
@Module({
  imports: [AudioModule],
  providers: [AudioResolver],
})
export class AudioGraphqlModule {}
