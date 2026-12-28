import { Injectable } from '@nestjs/common';
import { GraphQLError } from 'graphql';
import {
  badInput,
  MAX_PAGE_SIZE,
} from '../catalog/shared/graphql/catalog.args.js';
import { WorksService } from '../catalog/works/works.service.js';
import {
  isUuid,
  WorkKind,
  type WorkRef,
} from '../catalog/works/works.model.js';
import {
  ReactionsRepository,
  refKey,
  type MarkCursor,
  type MarkName,
} from './reactions.repository.js';
import type { SavedWorkConnection, WorkStateModel } from './reactions.model.js';

/** Most items one `workStates` asks about: a page's cards. */
export const MAX_STATES = 200;

export function notFound(message: string): never {
  throw new GraphQLError(message, { extensions: { code: 'NOT_FOUND' } });
}

const encodeCursor = (c: MarkCursor) =>
  Buffer.from(`${c.createdAt.getTime()}:${c.kind}:${c.itemId}`).toString(
    'base64url',
  );

function decodeCursor(cursor: string): MarkCursor {
  const [ms, kind, itemId] = Buffer.from(cursor, 'base64url')
    .toString()
    .split(':');
  const createdAt = new Date(Number(ms));
  if (
    !itemId ||
    Number.isNaN(createdAt.getTime()) ||
    !(Object.values(WorkKind) as string[]).includes(kind!) ||
    !/^[0-9a-f-]{36}$/i.test(itemId)
  )
    badInput('Invalid cursor');
  return { createdAt, kind: kind as WorkKind, itemId };
}

/** Likes and favorites of catalog items, by members. */
@Injectable()
export class ReactionsService {
  constructor(
    private readonly repo: ReactionsRepository,
    private readonly works: WorksService,
  ) {}

  /** Likes or saves an item, or takes the mark back; then its state for the member. */
  async set(
    name: MarkName,
    userId: string,
    ref: WorkRef,
    on: boolean,
  ): Promise<WorkStateModel> {
    if (on) {
      if ((await this.works.missing([ref])).length)
        notFound(`No ${ref.kind} with id ${ref.id}`);
      await this.repo.add(name, userId, ref);
    } else {
      await this.repo.remove(name, userId, ref);
    }
    const [state] = await this.states(userId, [ref]);
    return state!;
  }

  /** Each item's like count, and the member's marks on it (none for a guest). */
  async states(
    userId: string | null,
    refs: readonly WorkRef[],
  ): Promise<WorkStateModel[]> {
    if (refs.length > MAX_STATES)
      badInput(`At most ${MAX_STATES} items at a time`);
    if (!refs.every((r) => isUuid(r.id))) badInput('Not an item id');
    const unique = [...new Map(refs.map((r) => [refKey(r), r])).values()];
    const [counts, liked, favorited] = await Promise.all([
      this.repo.counts('likes', unique),
      userId ? this.repo.markedBy('likes', userId, unique) : new Set<string>(),
      userId
        ? this.repo.markedBy('favorites', userId, unique)
        : new Set<string>(),
    ]);
    return refs.map((r) => ({
      kind: r.kind,
      id: r.id,
      likes: counts.get(refKey(r)) ?? 0,
      liked: liked.has(refKey(r)),
      favorited: favorited.has(refKey(r)),
    }));
  }

  /**
   * A page of the member's likes or favorites, newest first. An item deleted from the catalog
   * since is left out of the page.
   */
  async list(
    ctx: object,
    locale: string,
    name: MarkName,
    userId: string,
    {
      kinds,
      first,
      after,
    }: { kinds: WorkKind[]; first: number; after?: string | null },
  ): Promise<SavedWorkConnection> {
    if (first < 1 || first > MAX_PAGE_SIZE)
      badInput(`first must be between 1 and ${MAX_PAGE_SIZE}`);
    const page = await this.repo.list(name, userId, {
      kinds,
      first,
      after: after ? decodeCursor(after) : undefined,
    });
    // Liked galleries and playlists are listed with them, not here.
    const marks = page.items.filter((m) =>
      (Object.values(WorkKind) as string[]).includes(m.kind),
    );
    const refs = marks.map((m) => ({ kind: m.kind as WorkKind, id: m.itemId }));
    const items = await this.works.load(ctx, locale, refs);
    const edges = marks.flatMap((m, i) => {
      const item = items[i];
      return item
        ? [
            {
              cursor: encodeCursor(m),
              node: {
                kind: m.kind as WorkKind,
                id: m.itemId,
                at: m.createdAt,
                item,
              },
            },
          ]
        : [];
    });
    const last = page.items.at(-1);
    return {
      edges,
      pageInfo: {
        hasNextPage: page.hasNextPage,
        endCursor: last ? encodeCursor(last) : null,
      },
    };
  }
}
