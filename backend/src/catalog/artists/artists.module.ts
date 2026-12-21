import { Module } from '@nestjs/common';
import { LookupsModule } from '../lookups/lookups.module.js';
import { SourcesModule } from '../sources/sources.module.js';
import { ArtistsLoaders } from './artists.loaders.js';
import { ArtistsRepository } from './artists.repository.js';
import { ArtistsResolver } from './artists.resolver.js';

/** Artists. Exports their loaders: every kind of work lists its artists. */
@Module({
  imports: [LookupsModule, SourcesModule],
  providers: [ArtistsRepository, ArtistsLoaders, ArtistsResolver],
  exports: [ArtistsRepository, ArtistsLoaders],
})
export class ArtistsModule {}
