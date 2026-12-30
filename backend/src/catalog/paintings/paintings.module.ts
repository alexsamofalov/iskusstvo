import { Module } from '@nestjs/common';
import { ArtistsModule } from '../artists/artists.module.js';
import { LookupsModule } from '../lookups/lookups.module.js';
import { MediaModule } from '../media/media.module.js';
import { SourcesModule } from '../sources/sources.module.js';
import { PaintingsLoaders } from './paintings.loaders.js';
import { PaintingsRepository } from './paintings.repository.js';
import {
  ArtistPaintingsResolver,
  PaintingsResolver,
} from './paintings.resolver.js';

@Module({
  imports: [LookupsModule, MediaModule, SourcesModule, ArtistsModule],
  providers: [
    PaintingsRepository,
    PaintingsLoaders,
    PaintingsResolver,
    ArtistPaintingsResolver,
  ],
  exports: [PaintingsRepository, PaintingsLoaders],
})
export class PaintingsModule {}
