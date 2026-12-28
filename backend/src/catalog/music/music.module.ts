import { Module } from '@nestjs/common';
import { ArtistsModule } from '../artists/artists.module.js';
import { LookupsModule } from '../lookups/lookups.module.js';
import { MediaModule } from '../media/media.module.js';
import {
  ArtistMusicTracksResolver,
  MusicAlbumsResolver,
  MusicTracksResolver,
} from './music-tracks.resolver.js';
import { MusicLoaders } from './music.loaders.js';
import { MusicRepository } from './music.repository.js';

@Module({
  imports: [LookupsModule, MediaModule, ArtistsModule],
  providers: [
    MusicRepository,
    MusicLoaders,
    MusicTracksResolver,
    MusicAlbumsResolver,
    ArtistMusicTracksResolver,
  ],
  exports: [MusicRepository, MusicLoaders],
})
export class MusicModule {}
