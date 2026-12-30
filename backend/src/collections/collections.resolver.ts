import { UseGuards } from '@nestjs/common';
import {
  Authenticate,
  AuthenticationGuard,
  CurrentUser,
} from '@nestjs/authentication';
import {
  Args,
  Context,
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
  badInput,
  checkLocale,
  LOCALE_ARG,
} from '../catalog/shared/graphql/catalog.args.js';
import {
  WorkKind,
  WorkRefInput,
  type WorkItemValue,
} from '../catalog/works/works.model.js';
import { WorksService } from '../catalog/works/works.service.js';
import { GqlThrottlerGuard } from '../common/gql-throttler.guard.js';
import { ReactionsRepository } from '../reactions/reactions.repository.js';
import { MEMBER_WRITES } from '../reactions/reactions.resolver.js';
import { CollectionsRepository } from './collections.repository.js';
import {
  CollectionItemModel,
  CollectionModel,
  CollectionType,
  CreateCollectionInput,
  KindCountModel,
  UpdateCollectionInput,
} from './collections.model.js';
import { CollectionsService, MAX_ITEMS } from './collections.service.js';

const ID_ARG = { type: () => ID };
const ITEM = { type: () => WorkRefInput };

@Resolver(() => CollectionModel)
@UseGuards(AuthenticationGuard)
export class CollectionsResolver {
  constructor(
    private readonly collections: CollectionsService,
    private readonly repo: CollectionsRepository,
    private readonly reactions: ReactionsRepository,
    private readonly works: WorksService,
  ) {}

  @Authenticate({ optional: true })
  @Query(() => CollectionModel, {
    description:
      'A gallery or playlist: public, or your own; NOT_FOUND otherwise',
  })
  collection(
    @Args('id', ID_ARG) id: string,
    @CurrentUser() user: User | null,
  ): Promise<CollectionModel> {
    return this.collections.get(id, user?.id ?? null);
  }

  @ResolveField(() => Int)
  itemCount(@Parent() c: CollectionModel): Promise<number> {
    return this.repo.itemCount(c.id);
  }

  @ResolveField(() => [KindCountModel], {
    description: 'How many works of each kind it holds',
  })
  async kindCounts(@Parent() c: CollectionModel): Promise<KindCountModel[]> {
    const rows = await this.repo.kindCounts(c.id);
    return rows.map((r) => ({ kind: r.kind as WorkKind, count: r.count }));
  }

  @ResolveField(() => [CollectionItemModel], {
    description:
      'Its works in order: of one kind (`kind`) or several (`kinds`), and a page of them (`first` after skipping `offset`), if asked',
  })
  async items(
    @Parent() c: CollectionModel,
    @Context() ctx: object,
    @Args('kind', { type: () => WorkKind, nullable: true })
    kind: WorkKind | null,
    @Args('kinds', { type: () => [WorkKind], nullable: true })
    kinds: WorkKind[] | null,
    @Args('first', { type: () => Int, nullable: true }) first: number | null,
    @Args('offset', { type: () => Int, nullable: true }) offset: number | null,
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<CollectionItemModel[]> {
    if (first !== null && (first < 1 || first > MAX_ITEMS))
      badInput(`first must be from 1 to ${MAX_ITEMS}`);
    if (offset !== null && (offset < 0 || offset > MAX_ITEMS))
      badInput(`offset must be from 0 to ${MAX_ITEMS}`);
    const rows = await this.repo.items(c.id, {
      kinds: [...(kind ? [kind] : []), ...(kinds ?? [])],
      limit: first ?? undefined,
      offset: offset ?? undefined,
    });
    const refs = rows.map((r) => ({ kind: r.kind as WorkKind, id: r.itemId }));
    const items = await this.works.load(ctx, checkLocale(locale), refs);
    return rows.flatMap((r, i) => {
      const item: WorkItemValue | null = items[i]!;
      return item
        ? [
            {
              kind: r.kind as WorkKind,
              id: r.itemId,
              position: r.position,
              addedAt: r.addedAt,
              item,
            },
          ]
        : [];
    });
  }

  @ResolveField(() => Boolean, {
    description: 'Whether it holds this work (for "Save to gallery")',
  })
  has(
    @Parent() c: CollectionModel,
    @Args('item', ITEM) item: WorkRefInput,
  ): Promise<boolean> {
    return this.repo.has(c.id, item);
  }

  @ResolveField(() => Int, { description: 'How many members like it' })
  async likes(@Parent() c: CollectionModel): Promise<number> {
    const ref = { kind: c.type, id: c.id };
    const counts = await this.reactions.counts('likes', [ref]);
    return counts.get(`${ref.kind}:${ref.id}`) ?? 0;
  }

  @ResolveField(() => Boolean, { description: 'The visitor likes it' })
  async liked(@Parent() c: CollectionModel): Promise<boolean> {
    if (!c.viewerId) return false;
    const ref = { kind: c.type, id: c.id };
    const mine = await this.reactions.markedBy('likes', c.viewerId, [ref]);
    return mine.size > 0;
  }
}

/** Changes to collections: signed in, 60 a minute, and only to your own. */
@Resolver(() => CollectionModel)
@UseGuards(AuthenticationGuard, GqlThrottlerGuard)
export class CollectionMutationsResolver {
  constructor(private readonly collections: CollectionsService) {}

  @Authenticate()
  @Throttle(MEMBER_WRITES)
  @Mutation(() => CollectionModel)
  createCollection(
    @Args('input') input: CreateCollectionInput,
    @CurrentUser() user: User,
  ) {
    return this.collections.create(user.id, input);
  }

  @Authenticate()
  @Throttle(MEMBER_WRITES)
  @Mutation(() => CollectionModel)
  updateCollection(
    @Args('id', ID_ARG) id: string,
    @Args('input') input: UpdateCollectionInput,
    @CurrentUser() user: User,
  ) {
    return this.collections.update(user.id, id, input);
  }

  @Authenticate()
  @Throttle(MEMBER_WRITES)
  @Mutation(() => Boolean)
  deleteCollection(@Args('id', ID_ARG) id: string, @CurrentUser() user: User) {
    return this.collections.delete(user.id, id);
  }

  @Authenticate()
  @Throttle(MEMBER_WRITES)
  @Mutation(() => CollectionModel, {
    description: 'Add a work at the end; nothing if it is there already',
  })
  addToCollection(
    @Args('id', ID_ARG) id: string,
    @Args('item', ITEM) item: WorkRefInput,
    @CurrentUser() user: User,
  ) {
    return this.collections.add(user.id, id, item);
  }

  @Authenticate()
  @Throttle(MEMBER_WRITES)
  @Mutation(() => CollectionModel)
  removeFromCollection(
    @Args('id', ID_ARG) id: string,
    @Args('item', ITEM) item: WorkRefInput,
    @CurrentUser() user: User,
  ) {
    return this.collections.remove(user.id, id, item);
  }

  @Authenticate()
  @Throttle(MEMBER_WRITES)
  @Mutation(() => CollectionModel, {
    description: 'Move a work to a position from 0; the others close up',
  })
  moveInCollection(
    @Args('id', ID_ARG) id: string,
    @Args('item', ITEM) item: WorkRefInput,
    @Args('position', { type: () => Int }) position: number,
    @CurrentUser() user: User,
  ) {
    return this.collections.move(user.id, id, item, position);
  }

  @Authenticate()
  @Throttle(MEMBER_WRITES)
  @Mutation(() => CollectionModel)
  likeCollection(@Args('id', ID_ARG) id: string, @CurrentUser() user: User) {
    return this.collections.setLike(user.id, id, true);
  }

  @Authenticate()
  @Throttle(MEMBER_WRITES)
  @Mutation(() => CollectionModel)
  unlikeCollection(@Args('id', ID_ARG) id: string, @CurrentUser() user: User) {
    return this.collections.setLike(user.id, id, false);
  }
}

/** `me.collections`: your galleries or playlists, private ones included. */
@Resolver(() => AccountModel)
export class AccountCollectionsResolver {
  constructor(private readonly service: CollectionsService) {}

  @ResolveField(() => [CollectionModel], {
    description: 'Your galleries or playlists, last changed first',
  })
  collections(
    @Parent() account: AccountModel,
    @Args('type', { type: () => CollectionType }) type: CollectionType,
  ): Promise<CollectionModel[]> {
    return this.service.mine(account.id, type);
  }
}
