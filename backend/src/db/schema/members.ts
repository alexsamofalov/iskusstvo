import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './accounts.js';
import { id } from './columns.js';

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

export const collectionType = pgEnum('collection_type', [
  'gallery',
  'playlist',
]);
export const collectionVisibility = pgEnum('collection_visibility', [
  'public',
  'private',
]);

/**
 * A member's galleries (paintings, music, poems and novels together) and playlists (tracks,
 * in order). A public one has a page anyone can open; a private one is its owner's alone.
 */
export const collections = pgTable(
  'collections',
  {
    id: id(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: collectionType('type').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    visibility: collectionVisibility('visibility').notNull().default('private'),
    createdAt: at('created_at'),
    /** Its name, description, visibility or works last changed. */
    updatedAt: at('updated_at'),
  },
  (t) => [
    index('collections_owner_idx').on(t.ownerId, t.type, t.updatedAt),
    check('collections_name_check', sql`length(${t.name}) BETWEEN 1 AND 80`),
    check(
      'collections_description_check',
      sql`length(${t.description}) BETWEEN 1 AND 1000`,
    ),
  ],
);

/**
 * The works of a collection, in order (positions 0, 1, 2… with no gaps). A work is in a
 * collection once; which kinds go in which type of collection, the service decides.
 */
export const collectionItems = pgTable(
  'collection_items',
  {
    collectionId: uuid('collection_id')
      .notNull()
      .references(() => collections.id, { onDelete: 'cascade' }),
    kind: workKind('kind').notNull(),
    itemId: uuid('item_id').notNull(),
    position: integer('position').notNull(),
    addedAt: at('added_at'),
  },
  (t) => [
    primaryKey({ columns: [t.collectionId, t.kind, t.itemId] }),
    index('collection_items_order_idx').on(t.collectionId, t.position),
    check(
      'collection_items_kind_check',
      sql`${t.kind} IN ('painting', 'track', 'poem', 'novel')`,
    ),
    check('collection_items_position_check', sql`${t.position} >= 0`),
  ],
);

export type Collection = typeof collections.$inferSelect;
export type CollectionItem = typeof collectionItems.$inferSelect;
