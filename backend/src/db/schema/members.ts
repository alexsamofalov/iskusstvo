import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './accounts.js';

// Milliseconds, as a JS Date holds them: a page cursor made from one is exact.
const at = (name: string) =>
  timestamp(name, { withTimezone: true, precision: 3 }).notNull().defaultNow();

/**
 * What a member can like, save or collect: a work, an artist, or a member's gallery or playlist.
 * One id column points at the table of its kind, so it has no foreign key: reads join the
 * kind's table, and a deleted work drops out of them.
 */
export const workKind = pgEnum('work_kind', [
  'painting',
  'track',
  'poem',
  'novel',
  'artist',
  'gallery',
  'playlist',
]);
export type WorkKindValue = (typeof workKind.enumValues)[number];

/** Kinds that can be saved as favorites: works and artists, not galleries or playlists. */
export const FAVORITE_KINDS = [
  'painting',
  'track',
  'poem',
  'novel',
  'artist',
] as const satisfies readonly WorkKindValue[];

/** A member's mark on an item: who, what, when. Likes and favorites share it. */
function marks<const T extends string>(
  table: T,
  kinds?: readonly WorkKindValue[],
) {
  return pgTable(
    table,
    {
      userId: uuid('user_id')
        .notNull()
        .references(() => users.id, { onDelete: 'cascade' }),
      kind: workKind('kind').notNull(),
      itemId: uuid('item_id').notNull(),
      createdAt: at('created_at'),
    },
    (t) => [
      primaryKey({ columns: [t.userId, t.kind, t.itemId] }),
      // Counts per item, and the newest first per member.
      index(`${table}_item_idx`).on(t.kind, t.itemId),
      index(`${table}_user_created_idx`).on(t.userId, t.createdAt),
      ...(kinds
        ? [
            check(
              `${table}_kind_check`,
              sql`${t.kind} IN (${sql.join(
                kinds.map((k) => sql.raw(`'${k}'`)),
                sql`, `,
              )})`,
            ),
          ]
        : []),
    ],
  );
}

/** Public hearts: anyone sees how many an item has. */
export const likes = marks('likes');

/** A member's own saved items, seen by nobody else. */
export const favorites = marks('favorites', FAVORITE_KINDS);

export type Mark = typeof likes.$inferSelect;
