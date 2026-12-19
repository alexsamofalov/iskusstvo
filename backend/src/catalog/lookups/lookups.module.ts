import { Module } from '@nestjs/common';
import { LookupsLoaders } from './lookups.loaders.js';
import { LookupsRepository } from './lookups.repository.js';
import { StylesResolver } from './styles.resolver.js';

/** Styles, art types, keywords, languages and the other lookups every feature links to. */
@Module({
  providers: [LookupsRepository, LookupsLoaders, StylesResolver],
  exports: [LookupsRepository, LookupsLoaders],
})
export class LookupsModule {}
