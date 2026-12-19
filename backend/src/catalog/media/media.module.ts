import { Module } from '@nestjs/common';
import { MediaLoaders } from './media.loaders.js';
import { MediaRepository } from './media.repository.js';

/** Loads the imported files (images, mp3s, book files) that catalog rows link to. */
@Module({
  providers: [MediaRepository, MediaLoaders],
  exports: [MediaRepository, MediaLoaders],
})
export class MediaModule {}
