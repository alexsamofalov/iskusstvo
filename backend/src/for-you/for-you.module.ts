import { Module } from '@nestjs/common';
import { WorksModule } from '../catalog/works/works.module.js';
import { ForYouRepository } from './for-you.repository.js';
import { ForYouResolver } from './for-you.resolver.js';
import { ForYouService } from './for-you.service.js';

/** The endless feed under the salon, picked from what a member liked. */
@Module({
  imports: [WorksModule],
  providers: [ForYouRepository, ForYouService, ForYouResolver],
})
export class ForYouModule {}
