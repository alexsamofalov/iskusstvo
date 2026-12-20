import { Module } from '@nestjs/common';
import { ArtistsModule } from './artists/artists.module.js';
import { BooksModule } from './books/books.module.js';
import { LiteratureModule } from './literature/literature.module.js';
import { LookupsModule } from './lookups/lookups.module.js';
import { MediaModule } from './media/media.module.js';
import { MusicModule } from './music/music.module.js';
import { PaintingsModule } from './paintings/paintings.module.js';
import { SourcesModule } from './sources/sources.module.js';

const FEATURES = [
  LookupsModule,
  MediaModule,
  SourcesModule,
  ArtistsModule,
  PaintingsModule,
  MusicModule,
  LiteratureModule,
  BooksModule,
];

/**
 * The catalog, one module per feature: artists, paintings, music, literature (novels, poems)
 * and books, over the shared lookups and media. Read-only and public. Each feature's
 * repository is exported for scripts and tests.
 */
@Module({ imports: FEATURES, exports: FEATURES })
export class CatalogModule {}
