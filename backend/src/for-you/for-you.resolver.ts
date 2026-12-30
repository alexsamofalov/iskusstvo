import { UseGuards } from '@nestjs/common';
import {
  Authenticate,
  AuthenticationGuard,
  CurrentUser,
} from '@nestjs/authentication';
import { Args, Context, Query, Resolver } from '@nestjs/graphql';
import type { User } from '../accounts/user.js';
import {
  checkLocale,
  LOCALE_ARG,
} from '../catalog/shared/graphql/catalog.args.js';
import { ForYouPageModel } from './for-you.model.js';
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
  ): Promise<ForYouPageModel> {
    return this.service.page(ctx, user?.id ?? null, checkLocale(locale), after);
  }
}
