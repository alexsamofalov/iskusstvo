import { UseGuards } from '@nestjs/common';
import {
  Authenticate,
  AuthenticationGuard,
  CurrentUser,
} from '@nestjs/authentication';
import { Args, Context, Int, Query, Resolver } from '@nestjs/graphql';
import type { User } from '../accounts/user.js';
import {
  checkLocale,
  LOCALE_ARG,
} from '../catalog/shared/graphql/catalog.args.js';
import { WorkKind, WorkRefInput } from '../catalog/works/works.model.js';
import { ReadingLength } from '../catalog/salon/browse.js';
import { FeedWorkModel, ForYouPageModel } from './for-you.model.js';
import { ForYouService } from './for-you.service.js';

@Resolver(() => ForYouPageModel)
@UseGuards(AuthenticationGuard)
export class ForYouResolver {
  constructor(private readonly service: ForYouService) {}

  @Authenticate({ optional: true })
  @Query(() => ForYouPageModel, {
    description:
      'An endless feed of works related to what the visitor liked (12 a page); for a guest, the most liked works and then the rest',
  })
  forYou(
    @Context() ctx: object,
    @CurrentUser() user: User | null,
    @Args('after', { type: () => String, nullable: true }) after: string | null,
    @Args('locale', LOCALE_ARG) locale: string,
    @Args('length', {
      type: () => ReadingLength,
      nullable: true,
      description: 'Only novels as long to read as this',
    })
    length?: ReadingLength | null,
  ): Promise<ForYouPageModel> {
    return this.service.page(
      ctx,
      user?.id ?? null,
      checkLocale(locale),
      after,
      length ?? undefined,
    );
  }

  @Authenticate({ optional: true })
  @Query(() => [FeedWorkModel], {
    description:
      'Works most like one work (of its kind, or of `kind`): by its artist, styles, moods and keywords; only works that share something, never itself',
  })
  related(
    @Context() ctx: object,
    @Args('item', { type: () => WorkRefInput }) item: WorkRefInput,
    @Args('kind', { type: () => WorkKind, nullable: true })
    kind: WorkKind | null,
    @Args('first', { type: () => Int, defaultValue: 12 }) first: number,
    @Args('offset', { type: () => Int, defaultValue: 0 }) offset: number,
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<FeedWorkModel[]> {
    return this.service.related(
      ctx,
      item,
      kind,
      first,
      offset,
      checkLocale(locale),
    );
  }
}
