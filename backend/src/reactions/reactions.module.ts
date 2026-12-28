import { Module } from '@nestjs/common';
import { WorksModule } from '../catalog/works/works.module.js';
import { ReactionsRepository } from './reactions.repository.js';
import {
  AccountReactionsResolver,
  ReactionsResolver,
} from './reactions.resolver.js';
import { ReactionsService } from './reactions.service.js';

/** Likes (public counts) and favorites (private) of catalog items, by members. */
@Module({
  imports: [WorksModule],
  providers: [
    ReactionsRepository,
    ReactionsService,
    ReactionsResolver,
    AccountReactionsResolver,
  ],
  exports: [ReactionsRepository],
})
export class ReactionsModule {}
