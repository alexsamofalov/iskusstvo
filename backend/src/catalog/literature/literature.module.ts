import { Module } from '@nestjs/common';
import { ArtistsModule } from '../artists/artists.module.js';
import { SourcesModule } from '../sources/sources.module.js';
import { LookupsModule } from '../lookups/lookups.module.js';
import { MediaModule } from '../media/media.module.js';
import {
  ArtistWorksResolver,
  NovelsResolver,
  PoemsResolver,
} from './literary-works.resolver.js';
import { LiteratureLoaders } from './literature.loaders.js';
import { LiteratureRepository } from './literature.repository.js';
import {
  PoemTextLanguageResolver,
  PoemTextsResolver,
} from './poem-texts.resolver.js';

/** Novels and poems. Exports their loaders: books list the works they contain. */
@Module({
  imports: [LookupsModule, MediaModule, ArtistsModule, SourcesModule],
  providers: [
    LiteratureRepository,
    LiteratureLoaders,
    NovelsResolver,
    PoemsResolver,
    ArtistWorksResolver,
    PoemTextsResolver,
    PoemTextLanguageResolver,
  ],
  exports: [LiteratureRepository, LiteratureLoaders],
})
export class LiteratureModule {}
