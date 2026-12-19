import { Module } from '@nestjs/common';
import { CatalogRepository } from './catalog.repository.js';
import { MusicRepository } from './music.repository.js';
import { MusicTracksResolver } from './graphql/music-tracks.resolver.js';
import { ArtistsResolver } from './graphql/artists.resolver.js';
import { CatalogLoaders } from './graphql/catalog.loaders.js';
import { PaintingsResolver } from './graphql/paintings.resolver.js';
import { StylesResolver } from './graphql/styles.resolver.js';

/** Artists, paintings and music: the read side (the GraphQL API is CatalogGraphqlModule). */
@Module({
  providers: [CatalogRepository, MusicRepository],
  exports: [CatalogRepository, MusicRepository],
})
export class CatalogModule {}

/** GraphQL API for artists, paintings, music and styles (read-only, public). */
@Module({
  imports: [CatalogModule],
  providers: [
    CatalogLoaders,
    ArtistsResolver,
    PaintingsResolver,
    StylesResolver,
    MusicTracksResolver,
  ],
})
export class CatalogGraphqlModule {}
