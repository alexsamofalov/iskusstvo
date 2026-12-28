import { Module } from '@nestjs/common';
import { ArtistsModule } from '../artists/artists.module.js';
import { LiteratureModule } from '../literature/literature.module.js';
import { MusicModule } from '../music/music.module.js';
import { PaintingsModule } from '../paintings/paintings.module.js';
import { WorksService } from './works.service.js';

/**
 * Catalog items of every kind by id: the top of the catalog, above the features it loads
 * through. For what members keep; the catalog itself never imports it.
 */
@Module({
  imports: [PaintingsModule, MusicModule, LiteratureModule, ArtistsModule],
  providers: [WorksService],
  exports: [WorksService],
})
export class WorksModule {}
