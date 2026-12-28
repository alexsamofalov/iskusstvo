import { Injectable } from '@nestjs/common';
import { badInput } from '../catalog/shared/graphql/catalog.args.js';
import { WorkKind } from '../catalog/works/works.model.js';
import { WorksService } from '../catalog/works/works.service.js';
import type { ForYouPageModel } from './for-you.model.js';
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

const KIND: Record<FeedKind, WorkKind> = {
  painting: WorkKind.PAINTING,
  track: WorkKind.TRACK,
  poem: WorkKind.POEM,
  novel: WorkKind.NOVEL,
};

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

  async page(
    ctx: object,
    userId: string | null,
    locale: string,
    after: string | null,
  ): Promise<ForYouPageModel> {
    const page = parsePage(after);
    const seed = seedFor(userId);
    const quota = new Map<FeedKind, number>();
    for (const kind of PAGE_PATTERN)
      quota.set(kind, (quota.get(kind) ?? 0) + 1);
    const [personal, ...lists] = await Promise.all([
      userId ? this.repo.hasLikes(userId) : Promise.resolve(false),
      ...[...quota].map(([kind, n]) =>
        this.repo.ranked(kind, likedBy(userId), seed, page * n, n),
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
