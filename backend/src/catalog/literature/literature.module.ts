import { Module } from '@nestjs/common';
import { ArtistsModule } from '../artists/artists.module.js';
import { LookupsModule } from '../lookups/lookups.module.js';
import {
  ArtistWorksResolver,
  NovelsResolver,
  PoemsResolver,
} from './literary-works.resolver.js';
import { LiteratureLoaders } from './literature.loaders.js';
import { LiteratureRepository } from './literature.repository.js';

/** Novels and poems. Exports their loaders: books list the works they contain. */
@Module({
  imports: [LookupsModule, ArtistsModule],
  providers: [
    LiteratureRepository,
    LiteratureLoaders,
    NovelsResolver,
    PoemsResolver,
    ArtistWorksResolver,
  ],
  exports: [LiteratureRepository, LiteratureLoaders],
})
export class LiteratureModule {}
