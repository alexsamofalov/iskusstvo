import { UseGuards } from '@nestjs/common';
import {
  Authenticate,
  AuthenticationGuard,
  CurrentUser,
} from '@nestjs/authentication';
import {
  Args,
  Context,
  Int,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { Throttle } from '@nestjs/throttler';
import { AccountModel } from '../accounts/account.model.js';
import type { User } from '../accounts/user.js';
import {
  checkLocale,
  LOCALE_ARG,
} from '../catalog/shared/graphql/catalog.args.js';
import { WorkKind, WorkRefInput } from '../catalog/works/works.model.js';
import { GqlThrottlerGuard } from '../common/gql-throttler.guard.js';
import { SavedWorkConnection, WorkStateModel } from './reactions.model.js';
import { ReactionsService } from './reactions.service.js';
import type { MarkName } from './reactions.repository.js';

/** What a member may change in a minute: likes, saves, collections, reading places. */
export const MEMBER_WRITES = { default: { limit: 60, ttl: 60_000 } };

const ITEM = { type: () => WorkRefInput };

@Resolver(() => WorkStateModel)
@UseGuards(AuthenticationGuard)
export class ReactionsResolver {
  constructor(private readonly reactions: ReactionsService) {}

  @Authenticate({ optional: true })
  @Query(() => [WorkStateModel], {
    description:
      'Likes of each item, and whether the visitor liked and saved it (at most 200 items)',
  })
  workStates(
    @Args('items', { type: () => [WorkRefInput] }) items: WorkRefInput[],
    @CurrentUser() user: User | null,
  ): Promise<WorkStateModel[]> {
    return this.reactions.states(user?.id ?? null, items);
  }

  @Authenticate()
  @UseGuards(GqlThrottlerGuard)
  @Throttle(MEMBER_WRITES)
  @Mutation(() => WorkStateModel, { description: 'Like an item (signed in)' })
  like(@Args('item', ITEM) item: WorkRefInput, @CurrentUser() user: User) {
    return this.reactions.set('likes', user.id, item, true);
  }

  @Authenticate()
  @UseGuards(GqlThrottlerGuard)
  @Throttle(MEMBER_WRITES)
  @Mutation(() => WorkStateModel, {
    description: 'Take a like back (signed in)',
  })
  unlike(@Args('item', ITEM) item: WorkRefInput, @CurrentUser() user: User) {
    return this.reactions.set('likes', user.id, item, false);
  }

  @Authenticate()
  @UseGuards(GqlThrottlerGuard)
  @Throttle(MEMBER_WRITES)
  @Mutation(() => WorkStateModel, {
    description: 'Save an item to your favorites (signed in)',
  })
  favorite(@Args('item', ITEM) item: WorkRefInput, @CurrentUser() user: User) {
    return this.reactions.set('favorites', user.id, item, true);
  }

  @Authenticate()
  @UseGuards(GqlThrottlerGuard)
  @Throttle(MEMBER_WRITES)
  @Mutation(() => WorkStateModel, {
    description: 'Take an item out of your favorites (signed in)',
  })
  unfavorite(
    @Args('item', ITEM) item: WorkRefInput,
    @CurrentUser() user: User,
  ) {
    return this.reactions.set('favorites', user.id, item, false);
  }
}

/** `me.likes` and `me.favorites`: only `me` is ever an AccountModel, so they are the member's own. */
@Resolver(() => AccountModel)
export class AccountReactionsResolver {
  constructor(private readonly reactions: ReactionsService) {}

  private list(
    name: MarkName,
    account: AccountModel,
    ctx: object,
    locale: string,
    kind: WorkKind | null,
    first: number,
    after: string | null,
  ) {
    return this.reactions.list(ctx, checkLocale(locale), name, account.id, {
      kinds: kind ? [kind] : [],
      first,
      after,
    });
  }

  @ResolveField(() => SavedWorkConnection, {
    description: 'What you saved, newest first',
  })
  favorites(
    @Parent() account: AccountModel,
    @Context() ctx: object,
    @Args('kind', { type: () => WorkKind, nullable: true })
    kind: WorkKind | null,
    @Args('first', { type: () => Int, defaultValue: 24 }) first: number,
    @Args('after', { type: () => String, nullable: true }) after: string | null,
    @Args('locale', LOCALE_ARG) locale: string,
  ) {
    return this.list('favorites', account, ctx, locale, kind, first, after);
  }

  @ResolveField(() => SavedWorkConnection, {
    description: 'What you liked, newest first',
  })
  likes(
    @Parent() account: AccountModel,
    @Context() ctx: object,
    @Args('kind', { type: () => WorkKind, nullable: true })
    kind: WorkKind | null,
    @Args('first', { type: () => Int, defaultValue: 24 }) first: number,
    @Args('after', { type: () => String, nullable: true }) after: string | null,
    @Args('locale', LOCALE_ARG) locale: string,
  ) {
    return this.list('likes', account, ctx, locale, kind, first, after);
  }
}
