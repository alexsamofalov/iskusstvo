import { Module } from '@nestjs/common';
import { WorksModule } from '../catalog/works/works.module.js';
import { ReactionsModule } from '../reactions/reactions.module.js';
import { CollectionsRepository } from './collections.repository.js';
import {
  AccountCollectionsResolver,
  CollectionMutationsResolver,
  CollectionsResolver,
} from './collections.resolver.js';
import { CollectionsService } from './collections.service.js';

/** Members' galleries and playlists, public or private, and their likes. */
@Module({
  imports: [WorksModule, ReactionsModule],
  providers: [
    CollectionsRepository,
    CollectionsService,
    CollectionsResolver,
    CollectionMutationsResolver,
    AccountCollectionsResolver,
  ],
})
export class CollectionsModule {}
