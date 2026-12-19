import { Module } from '@nestjs/common';
import { CatalogRepository } from './catalog.repository.js';
import { ArtistsResolver } from './graphql/artists.resolver.js';
import { CatalogLoaders } from './graphql/catalog.loaders.js';
import { PaintingsResolver } from './graphql/paintings.resolver.js';
import { StylesResolver } from './graphql/styles.resolver.js';

/** Artists and paintings: the read side (the GraphQL API is CatalogGraphqlModule). */
@Module({
  providers: [CatalogRepository],
  exports: [CatalogRepository],
})
export class CatalogModule {}

/** GraphQL API for artists, paintings and styles (read-only, public). */
@Module({
  imports: [CatalogModule],
  providers: [
    CatalogLoaders,
    ArtistsResolver,
    PaintingsResolver,
    StylesResolver,
  ],
})
export class CatalogGraphqlModule {}
