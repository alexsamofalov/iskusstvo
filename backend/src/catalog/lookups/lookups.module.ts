import { Module } from '@nestjs/common';
import { LookupsLoaders } from './lookups.loaders.js';
import { LookupsRepository } from './lookups.repository.js';
import { MoodsResolver } from './moods.resolver.js';
import { StylesResolver } from './styles.resolver.js';

/** Styles, moods, art types, keywords, languages and the other lookups every feature links to. */
@Module({
  providers: [LookupsRepository, LookupsLoaders, StylesResolver, MoodsResolver],
  exports: [LookupsRepository, LookupsLoaders],
})
export class LookupsModule {}
