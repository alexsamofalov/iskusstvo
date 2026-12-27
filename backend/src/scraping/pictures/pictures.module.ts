import { Module } from '@nestjs/common';
import { ImagesModule } from '../../images/images.module.js';
import { ScrapingModule } from '../scraping.module.js';
import { PicturesService } from './pictures.service.js';

/** Pictures of works and artists from Wikimedia, for the CLI (`scrape:pictures`). */
@Module({
  imports: [ScrapingModule, ImagesModule],
  providers: [PicturesService],
  exports: [PicturesService],
})
export class PicturesModule {}
