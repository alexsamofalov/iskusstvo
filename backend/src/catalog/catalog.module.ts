import { Module } from '@nestjs/common';
import { CatalogRepository } from './catalog.repository.js';
import { LiteratureRepository } from './literature.repository.js';
import { MusicRepository } from './music.repository.js';
import { MusicTracksResolver } from './graphql/music-tracks.resolver.js';
import { ArtistsResolver } from './graphql/artists.resolver.js';
import { CatalogLoaders } from './graphql/catalog.loaders.js';
import {
  NovelsResolver,
  PoemsResolver,
} from './graphql/literary-works.resolver.js';
import { PaintingsResolver } from './graphql/paintings.resolver.js';
import { StylesResolver } from './graphql/styles.resolver.js';

/** Artists, paintings, music and literature: the read side (the GraphQL API is CatalogGraphqlModule). */
@Module({
  providers: [CatalogRepository, MusicRepository, LiteratureRepository],
  exports: [CatalogRepository, MusicRepository, LiteratureRepository],
})
export class CatalogModule {}

/** GraphQL API for artists, paintings, music, literature and styles (read-only, public). */
@Module({
  imports: [CatalogModule],
  providers: [
    CatalogLoaders,
    ArtistsResolver,
    PaintingsResolver,
    StylesResolver,
    MusicTracksResolver,
    NovelsResolver,
    PoemsResolver,
  ],
})
export class CatalogGraphqlModule {}
