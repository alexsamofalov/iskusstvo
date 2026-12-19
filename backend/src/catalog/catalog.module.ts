import { Module } from '@nestjs/common';
import { CatalogRepository } from './catalog.repository.js';

/** Artists and paintings: the read side (the GraphQL API is CatalogGraphqlModule). */
@Module({
  providers: [CatalogRepository],
  exports: [CatalogRepository],
})
export class CatalogModule {}
