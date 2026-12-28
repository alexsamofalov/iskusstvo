import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../db/db.module.js';
import {
  favorites,
  likes,
  type Mark,
  type WorkKindValue,
} from '../db/schema/index.js';

/** Likes or favorites: the two tables have the same columns. */
export type MarkTable = typeof likes;
// Same columns, different names: one type serves both, as in catalog/shared/links.ts.
export const MARKS = {
  likes,
  favorites: favorites as unknown as MarkTable,
} as const;
export type MarkName = keyof typeof MARKS;

export interface ItemRef {
  kind: WorkKindValue;
  id: string;
}

/** Where a page of a member's marks goes on from: the last mark of the page before. */
export interface MarkCursor {
  createdAt: Date;
  kind: WorkKindValue;
  itemId: string;
}

export const refKey = (r: ItemRef) => `${r.kind}:${r.id}`;

/** The items of `refs`, grouped by kind: `(kind = 'a' AND item_id IN (…)) OR …`. */
function anyOf(table: MarkTable, refs: readonly ItemRef[]): SQL | undefined {
  const byKind = new Map<WorkKindValue, string[]>();
  for (const r of refs)
    byKind.set(r.kind, [...(byKind.get(r.kind) ?? []), r.id]);
  return or(
    ...[...byKind].map(([kind, ids]) =>
      and(eq(table.kind, kind), inArray(table.itemId, ids)),
    ),
  );
}

/**
 * A member's marks on items, in `likes` or `favorites`. Adding twice or removing what isn't
 * there changes nothing.
 */
@Injectable()
export class ReactionsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async add(name: MarkName, userId: string, ref: ItemRef): Promise<void> {
    await this.db
      .insert(MARKS[name])
      .values({ userId, kind: ref.kind, itemId: ref.id })
      .onConflictDoNothing();
  }

  async remove(name: MarkName, userId: string, ref: ItemRef): Promise<void> {
    const t = MARKS[name];
    await this.db
      .delete(t)
      .where(
        and(eq(t.userId, userId), eq(t.kind, ref.kind), eq(t.itemId, ref.id)),
      );
  }

  /** The member's marks among `refs`, as `refKey`s. */
  async markedBy(
    name: MarkName,
    userId: string,
    refs: readonly ItemRef[],
  ): Promise<Set<string>> {
    if (!refs.length) return new Set();
    const t = MARKS[name];
    const rows = await this.db
      .select({ kind: t.kind, id: t.itemId })
      .from(t)
      .where(and(eq(t.userId, userId), anyOf(t, refs)));
    return new Set(rows.map(refKey));
  }

  /** How many marks each of `refs` has, by `refKey` (absent: none). */
  async counts(
    name: MarkName,
    refs: readonly ItemRef[],
  ): Promise<Map<string, number>> {
    if (!refs.length) return new Map();
    const t = MARKS[name];
    const rows = await this.db
      .select({ kind: t.kind, id: t.itemId, n: count() })
      .from(t)
      .where(anyOf(t, refs))
      .groupBy(t.kind, t.itemId);
    return new Map(rows.map((r) => [refKey(r), r.n]));
  }

  /** The member's marks, newest first, of the kinds given (all when empty). */
  async list(
    name: MarkName,
    userId: string,
    {
      kinds,
      first,
      after,
    }: { kinds: readonly WorkKindValue[]; first: number; after?: MarkCursor },
  ): Promise<{ items: Mark[]; hasNextPage: boolean }> {
    const t = MARKS[name];
    const rows = await this.db
      .select()
      .from(t)
      .where(
        and(
          eq(t.userId, userId),
          kinds.length ? inArray(t.kind, [...kinds]) : undefined,
          after
            ? sql`(${t.createdAt}, ${t.kind}, ${t.itemId}) < (${after.createdAt}, ${after.kind}::work_kind, ${after.itemId}::uuid)`
            : undefined,
        ),
      )
      .orderBy(desc(t.createdAt), desc(t.kind), desc(t.itemId))
      .limit(first + 1);
    return { items: rows.slice(0, first), hasNextPage: rows.length > first };
  }
}
