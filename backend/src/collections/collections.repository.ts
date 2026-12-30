import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { DRIZZLE, type Database, type DbExecutor } from '../db/db.module.js';
import {
  collectionItems,
  collections,
  likes,
  users,
  type Collection,
  type CollectionItem,
  type WorkKindValue,
} from '../db/schema/index.js';

/** A collection with its owner's name and avatar file, as pages show it. */
export interface CollectionRow extends Collection {
  ownerName: string;
  ownerAvatar: string | null;
}

export interface CollectionFields {
  name: string;
  description: string | null;
  visibility: Collection['visibility'];
}

export interface ItemRef {
  kind: WorkKindValue;
  id: string;
}

const sameItem = (collectionId: string, ref: ItemRef) =>
  and(
    eq(collectionItems.collectionId, collectionId),
    eq(collectionItems.kind, ref.kind),
    eq(collectionItems.itemId, ref.id),
  );

/** Galleries and playlists, and their works in order. Positions stay 0, 1, 2… */
@Injectable()
export class CollectionsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  transaction<T>(work: (tx: DbExecutor) => Promise<T>): Promise<T> {
    return this.db.transaction(work);
  }

  private select(db: DbExecutor = this.db) {
    return db
      .select({
        id: collections.id,
        ownerId: collections.ownerId,
        type: collections.type,
        name: collections.name,
        description: collections.description,
        visibility: collections.visibility,
        createdAt: collections.createdAt,
        updatedAt: collections.updatedAt,
        ownerName: users.name,
        ownerAvatar: users.avatar,
      })
      .from(collections)
      .innerJoin(users, eq(users.id, collections.ownerId));
  }

  async findById(
    id: string,
    db: DbExecutor = this.db,
  ): Promise<CollectionRow | undefined> {
    const [row] = await this.select(db).where(eq(collections.id, id));
    return row;
  }

  /** Locks the row, so changes to one collection's works happen one at a time. */
  async lock(tx: DbExecutor, id: string): Promise<void> {
    await tx.execute(
      sql`SELECT 1 FROM collections WHERE id = ${id} FOR UPDATE`,
    );
  }

  /** The owner's collections of a type, last changed first. */
  listByOwner(
    ownerId: string,
    type: Collection['type'],
  ): Promise<CollectionRow[]> {
    return this.select()
      .where(and(eq(collections.ownerId, ownerId), eq(collections.type, type)))
      .orderBy(desc(collections.updatedAt), desc(collections.id));
  }

  async countByOwner(ownerId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(collections)
      .where(eq(collections.ownerId, ownerId));
    return row?.n ?? 0;
  }

  async create(
    tx: DbExecutor,
    ownerId: string,
    type: Collection['type'],
    fields: CollectionFields,
  ): Promise<string> {
    const [row] = await tx
      .insert(collections)
      .values({ ownerId, type, ...fields })
      .returning({ id: collections.id });
    return row!.id;
  }

  async update(
    id: string,
    fields: Partial<CollectionFields>,
    db: DbExecutor = this.db,
  ): Promise<void> {
    await db
      .update(collections)
      .set({ ...fields, updatedAt: new Date() })
      .where(eq(collections.id, id));
  }

  /** Deletes it, its works and the likes it got. */
  async delete(tx: DbExecutor, row: Collection): Promise<void> {
    await tx
      .delete(likes)
      .where(and(eq(likes.kind, row.type), eq(likes.itemId, row.id)));
    await tx.delete(collections).where(eq(collections.id, row.id));
  }

  /** A collection's works, in order; of the kinds given (all when empty), `limit` after `offset`. */
  items(
    collectionId: string,
    {
      kinds = [],
      limit,
      offset = 0,
    }: {
      kinds?: readonly WorkKindValue[];
      limit?: number;
      offset?: number;
    } = {},
  ): Promise<CollectionItem[]> {
    const query = this.db
      .select()
      .from(collectionItems)
      .where(
        and(
          eq(collectionItems.collectionId, collectionId),
          kinds.length ? inArray(collectionItems.kind, [...kinds]) : undefined,
        ),
      )
      .orderBy(asc(collectionItems.position))
      .offset(offset);
    return limit === undefined ? query : query.limit(limit);
  }

  /** How many works of each kind a collection holds. */
  async kindCounts(
    collectionId: string,
  ): Promise<{ kind: WorkKindValue; count: number }[]> {
    return this.db
      .select({ kind: collectionItems.kind, count: count() })
      .from(collectionItems)
      .where(eq(collectionItems.collectionId, collectionId))
      .groupBy(collectionItems.kind)
      .orderBy(collectionItems.kind);
  }

  async itemCount(collectionId: string, db: DbExecutor = this.db) {
    const [row] = await db
      .select({ n: count() })
      .from(collectionItems)
      .where(eq(collectionItems.collectionId, collectionId));
    return row?.n ?? 0;
  }

  async has(collectionId: string, ref: ItemRef): Promise<boolean> {
    const [row] = await this.db
      .select({ id: collectionItems.itemId })
      .from(collectionItems)
      .where(sameItem(collectionId, ref));
    return Boolean(row);
  }

  /** Appends the works not already in it, in the order given. */
  async append(
    tx: DbExecutor,
    collectionId: string,
    refs: readonly ItemRef[],
  ): Promise<void> {
    if (!refs.length) return;
    const start = await this.itemCount(collectionId, tx);
    await tx
      .insert(collectionItems)
      .values(
        refs.map((r, i) => ({
          collectionId,
          kind: r.kind,
          itemId: r.id,
          position: start + i,
        })),
      )
      .onConflictDoNothing();
    await this.renumber(tx, collectionId);
  }

  async remove(tx: DbExecutor, collectionId: string, ref: ItemRef) {
    const gone = await tx
      .delete(collectionItems)
      .where(sameItem(collectionId, ref))
      .returning({ id: collectionItems.itemId });
    if (gone.length) await this.renumber(tx, collectionId);
    return gone.length > 0;
  }

  /** Moves a work to `position` (clamped to the list), the others closing up around it. */
  async move(
    tx: DbExecutor,
    collectionId: string,
    ref: ItemRef,
    position: number,
  ): Promise<boolean> {
    const rows = await tx
      .select({ kind: collectionItems.kind, itemId: collectionItems.itemId })
      .from(collectionItems)
      .where(eq(collectionItems.collectionId, collectionId))
      .orderBy(asc(collectionItems.position));
    const at = rows.findIndex(
      (r) => r.kind === ref.kind && r.itemId === ref.id,
    );
    if (at < 0) return false;
    const [moved] = rows.splice(at, 1);
    rows.splice(Math.max(0, Math.min(position, rows.length)), 0, moved!);
    await this.write(tx, collectionId, rows);
    return true;
  }

  /** Positions 0, 1, 2… in the current order: after an insert or a delete. */
  private async renumber(tx: DbExecutor, collectionId: string) {
    await tx.execute(sql`
      UPDATE collection_items c SET position = n.position
      FROM (
        SELECT kind, item_id, row_number() OVER (ORDER BY position, added_at) - 1 AS position
        FROM collection_items WHERE collection_id = ${collectionId}
      ) n
      WHERE c.collection_id = ${collectionId} AND c.kind = n.kind AND c.item_id = n.item_id
        AND c.position <> n.position`);
  }

  private async write(
    tx: DbExecutor,
    collectionId: string,
    rows: { kind: WorkKindValue; itemId: string }[],
  ) {
    for (const [position, r] of rows.entries())
      await tx
        .update(collectionItems)
        .set({ position })
        .where(sameItem(collectionId, { kind: r.kind, id: r.itemId }));
  }
}
