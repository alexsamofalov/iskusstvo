import { Module } from '@nestjs/common';
import { SourcesLoaders } from './sources.loaders.js';
import { SourcesRepository } from './sources.repository.js';

/** Provenance of artists and paintings; their features add the `sources` fields. */
@Module({
  providers: [SourcesRepository, SourcesLoaders],
  exports: [SourcesRepository, SourcesLoaders],
})
export class SourcesModule {}
