import { UseGuards } from '@nestjs/common';
import {
  Authenticate,
  AuthenticationGuard,
  CurrentUser,
} from '@nestjs/authentication';
import {
  Args,
  ID,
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
import { GqlThrottlerGuard } from '../common/gql-throttler.guard.js';
import { MEMBER_WRITES } from '../reactions/reactions.resolver.js';
import {
  ReadingPlaceInput,
  ReadingProgressModel,
  ReadingStatus,
} from './reading.model.js';
import { ReadingService } from './reading.service.js';

const BOOK = { type: () => ID };

@Resolver(() => ReadingProgressModel)
@UseGuards(AuthenticationGuard)
export class ReadingResolver {
  constructor(private readonly reading: ReadingService) {}

  @Authenticate({ optional: true })
  @Query(() => ReadingProgressModel, {
    nullable: true,
    description:
      'Where you are in this book; null if never opened, or for a guest',
  })
  readingProgress(
    @Args('bookId', BOOK) bookId: string,
    @Args('locale', LOCALE_ARG) locale: string,
    @CurrentUser() user: User | null,
  ) {
    return user ? this.reading.get(user.id, bookId, checkLocale(locale)) : null;
  }

  @Authenticate()
  @UseGuards(GqlThrottlerGuard)
  @Throttle(MEMBER_WRITES)
  @Mutation(() => ReadingProgressModel, {
    description: 'Keep your place in a book; reaching its end marks it read',
  })
  saveReadingPlace(
    @Args('input') input: ReadingPlaceInput,
    @CurrentUser() user: User,
  ) {
    return this.reading.save(user.id, input);
  }

  @Authenticate()
  @UseGuards(GqlThrottlerGuard)
  @Throttle(MEMBER_WRITES)
  @Mutation(() => ReadingProgressModel)
  markBookRead(
    @Args('bookId', BOOK) bookId: string,
    @CurrentUser() user: User,
  ) {
    return this.reading.markRead(user.id, bookId, true);
  }

  @Authenticate()
  @UseGuards(GqlThrottlerGuard)
  @Throttle(MEMBER_WRITES)
  @Mutation(() => ReadingProgressModel, { nullable: true })
  markBookUnread(
    @Args('bookId', BOOK) bookId: string,
    @CurrentUser() user: User,
  ) {
    return this.reading.markRead(user.id, bookId, false);
  }
}

/** `me.reading`: the books you're reading, or have read. */
@Resolver(() => AccountModel)
export class AccountReadingResolver {
  constructor(private readonly service: ReadingService) {}

  @ResolveField(() => [ReadingProgressModel], {
    description: 'Being read: last read first. Read: last finished first',
  })
  reading(
    @Parent() account: AccountModel,
    @Args('status', {
      type: () => ReadingStatus,
      defaultValue: ReadingStatus.READING,
    })
    status: ReadingStatus,
    @Args('first', { type: () => Int, defaultValue: 24 }) first: number,
    @Args('locale', LOCALE_ARG) locale: string,
  ) {
    return this.service.list(account.id, status, first, checkLocale(locale));
  }
}
