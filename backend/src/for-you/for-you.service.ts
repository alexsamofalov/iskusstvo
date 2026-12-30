import { Injectable } from '@nestjs/common';
import { byLength, type ReadingLength } from '../catalog/salon/browse.js';
import { badInput } from '../catalog/shared/graphql/catalog.args.js';
import { sql } from 'drizzle-orm';
import {
  isUuid,
  WorkKind,
  type WorkRef,
} from '../catalog/works/works.model.js';
import { WorksService } from '../catalog/works/works.service.js';
import type { FeedWorkModel, ForYouPageModel } from './for-you.model.js';
import {
  ForYouRepository,
  likedBy,
  type FeedKind,
} from './for-you.repository.js';

/** One page, as the salon spaces its kinds: eight paintings, two pieces, a poem and a novel. */
export const PAGE_PATTERN: FeedKind[] = [
  'painting',
  'painting',
  'track',
  'painting',
  'poem',
  'painting',
  'painting',
  'track',
  'painting',
  'novel',
  'painting',
  'painting',
];
/** How far the feed goes (2,400 works): offsets past this would rank the catalog for nothing. */
export const MAX_PAGES = 200;
/** How many related works one call gives, and how far they go. */
export const RELATED = { first: 48, end: 480 };

const KIND: Record<FeedKind, WorkKind> = {
  painting: WorkKind.PAINTING,
  track: WorkKind.TRACK,
  poem: WorkKind.POEM,
  novel: WorkKind.NOVEL,
};

const KIND_OF: Record<string, FeedKind> = Object.fromEntries(
  Object.entries(KIND).map(([feed, work]) => [work, feed as FeedKind]),
);

/** "3" → page 3; anything else is a bad cursor. */
export function parsePage(after: string | null | undefined): number {
  if (after == null) return 0;
  if (!/^\d{1,4}$/.test(after) || Number(after) >= MAX_PAGES)
    throw badInput('No such page');
  return Number(after);
}

/** The visitor's seed: the same shuffle all day, a new one tomorrow. */
export function seedFor(userId: string | null, now = new Date()): string {
  return `${userId ?? 'guest'}:${now.toISOString().slice(0, 10)}`;
}

@Injectable()
export class ForYouService {
  constructor(
    private readonly repo: ForYouRepository,
    private readonly works: WorksService,
  ) {}

  /**
   * Works of `kind` (the item's own, unless asked) most like one work: its artist first, then
   * what it shares in style, mood and keywords, going round the artists. Only works that share
   * something, and never the work itself.
   */
  async related(
    ctx: object,
    ref: WorkRef,
    kind: WorkKind | null,
    first: number,
    offset: number,
    locale: string,
  ): Promise<FeedWorkModel[]> {
    const of = kind ?? ref.kind;
    if (!(of in KIND_OF))
      badInput('Related works are paintings, music, poems or novels');
    if (first < 1 || first > RELATED.first)
      badInput(`first must be from 1 to ${RELATED.first}`);
    if (offset < 0 || offset + first > RELATED.end)
      badInput(`Related works go as far as ${RELATED.end}`);
    if (!isUuid(ref.id)) return [];
    const rows = await this.repo.ranked(
      of as FeedKind,
      sql`SELECT ${ref.kind}::text AS kind, ${ref.id}::uuid AS item_id`,
      ref.id,
      offset,
      first,
      true,
    );
    const items = await this.works.load(
      ctx,
      locale,
      rows.map((r) => ({ kind: of, id: r.id })),
    );
    return rows.flatMap((r, i) =>
      items[i] ? [{ kind: of, id: r.id, item: items[i]!, related: true }] : [],
    );
  }

  async page(
    ctx: object,
    userId: string | null,
    locale: string,
    after: string | null,
    length?: ReadingLength,
  ): Promise<ForYouPageModel> {
    const page = parsePage(after);
    const seed = seedFor(userId);
    const quota = new Map<FeedKind, number>();
    for (const kind of PAGE_PATTERN)
      quota.set(kind, (quota.get(kind) ?? 0) + 1);
    const [personal, ...lists] = await Promise.all([
      userId ? this.repo.hasLikes(userId) : Promise.resolve(false),
      ...[...quota].map(([kind, n]) =>
        this.repo.ranked(
          kind,
          likedBy(userId),
          seed,
          page * n,
          n,
          false,
          kind === 'novel' ? byLength(length) : undefined,
        ),
      ),
    ]);
    const queues = new Map(
      [...quota.keys()].map((kind, i) => [kind, [...lists[i]!]]),
    );
    const picks = PAGE_PATTERN.flatMap((kind) => {
      const row = queues.get(kind)!.shift();
      return row
        ? [{ kind: KIND[kind], id: row.id, related: row.score > 0 }]
        : [];
    });
    const items = await this.works.load(ctx, locale, picks);
    return {
      items: picks.flatMap((p, i) =>
        items[i] ? [{ ...p, item: items[i] }] : [],
      ),
      next: picks.length && page + 1 < MAX_PAGES ? String(page + 1) : null,
      personal,
    };
  }
}
