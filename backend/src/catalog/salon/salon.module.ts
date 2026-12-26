import { Module } from '@nestjs/common';
import { ArtistsModule } from '../artists/artists.module.js';
import { LiteratureModule } from '../literature/literature.module.js';
import { MusicModule } from '../music/music.module.js';
import { PaintingsModule } from '../paintings/paintings.module.js';
import { SalonRepository } from './salon.repository.js';
import { SalonResolver } from './salon.resolver.js';

/** Today's salon, pairings and the listening room: picks across paintings, music and literature. */
@Module({
  imports: [ArtistsModule, PaintingsModule, MusicModule, LiteratureModule],
  providers: [SalonRepository, SalonResolver],
  exports: [SalonRepository],
})
export class SalonModule {}
