import { Injectable } from '@nestjs/common';
import { InjectDisk, type StorageDisk } from '@nestjs/storage';
import { avatarKey } from '../accounts/avatar.js';
import { badInput } from '../catalog/shared/graphql/catalog.args.js';
import {
  isUuid,
  WorkKind,
  type WorkRef,
} from '../catalog/works/works.model.js';
import { WorksService } from '../catalog/works/works.service.js';
import { ReactionsRepository } from '../reactions/reactions.repository.js';
import { notFound } from '../reactions/reactions.service.js';
import { PUBLIC_DISK } from '../storage/storage.config.js';
import {
  CollectionsRepository,
  type CollectionFields,
  type CollectionRow,
} from './collections.repository.js';
import {
  CollectionType,
  Visibility,
  type CollectionModel,
  type CreateCollectionInput,
  type UpdateCollectionInput,
} from './collections.model.js';

/** Collections one member may have, galleries and playlists together. */
export const MAX_COLLECTIONS = 200;
/** Works in one collection. */
export const MAX_ITEMS = 500;

/** What each type of collection holds. */
export const KINDS_IN: Record<CollectionType, readonly WorkKind[]> = {
  [CollectionType.GALLERY]: [
    WorkKind.PAINTING,
    WorkKind.TRACK,
    WorkKind.POEM,
    WorkKind.NOVEL,
  ],
  [CollectionType.PLAYLIST]: [WorkKind.TRACK],
};

/** Length in code points, as Postgres's length() counts. */
const chars = (s: string) =>
  s.length - (s.match(/[\uD800-\uDBFF]/g)?.length ?? 0);

function cleanName(name: string): string {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (chars(clean) < 1 || chars(clean) > 80)
    badInput('The name must be 1 to 80 characters');
  return clean;
}

function cleanDescription(
  description: string | null | undefined,
): string | null {
  const clean = description?.trim() ?? '';
  if (chars(clean) > 1000)
    badInput('The description must be at most 1000 characters');
  return clean || null;
}

/**
 * Members' galleries and playlists. Only the owner changes one; a private one is the owner's
 * alone, and to anyone else it doesn't exist (NOT_FOUND, never "forbidden").
 */
@Injectable()
export class CollectionsService {
  constructor(
    private readonly repo: CollectionsRepository,
    private readonly works: WorksService,
    private readonly reactions: ReactionsRepository,
    @InjectDisk(PUBLIC_DISK) private readonly publicDisk: StorageDisk,
  ) {}

  view(row: CollectionRow, viewerId: string | null): CollectionModel {
    return {
      id: row.id,
      type: row.type as CollectionType,
      name: row.name,
      description: row.description,
      visibility: row.visibility as Visibility,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      owner: {
        name: row.ownerName,
        avatar: row.ownerAvatar
          ? this.publicDisk.url(avatarKey(row.ownerId, row.ownerAvatar))
          : null,
      },
      mine: row.ownerId === viewerId,
      ownerId: row.ownerId,
      viewerId,
    };
  }

  /** The collection, if the viewer may see it. */
  async find(
    id: string,
    viewerId: string | null,
  ): Promise<CollectionRow | undefined> {
    if (!isUuid(id)) return undefined;
    const row = await this.repo.findById(id);
    return row && (row.visibility === 'public' || row.ownerId === viewerId)
      ? row
      : undefined;
  }

  async get(id: string, viewerId: string | null): Promise<CollectionModel> {
    const row = await this.find(id, viewerId);
    return row ? this.view(row, viewerId) : notFound('No such collection');
  }

  async mine(userId: string, type: CollectionType): Promise<CollectionModel[]> {
    const rows = await this.repo.listByOwner(userId, type);
    return rows.map((row) => this.view(row, userId));
  }

  async create(
    userId: string,
    input: CreateCollectionInput,
  ): Promise<CollectionModel> {
    const fields: CollectionFields = {
      name: cleanName(input.name),
      description: cleanDescription(input.description),
      visibility: input.visibility,
    };
    const items = input.items ?? [];
    await this.checkItems(input.type, items, items.length);
    if ((await this.repo.countByOwner(userId)) >= MAX_COLLECTIONS)
      badInput(
        `You can have at most ${MAX_COLLECTIONS} galleries and playlists`,
      );
    const id = await this.repo.transaction(async (tx) => {
      const id = await this.repo.create(tx, userId, input.type, fields);
      await this.repo.append(tx, id, items);
      return id;
    });
    return this.get(id, userId);
  }

  async update(
    userId: string,
    id: string,
    input: UpdateCollectionInput,
  ): Promise<CollectionModel> {
    await this.owned(userId, id);
    await this.repo.update(id, {
      ...(input.name != null && { name: cleanName(input.name) }),
      ...(input.description !== undefined && {
        description: cleanDescription(input.description),
      }),
      ...(input.visibility != null && { visibility: input.visibility }),
    });
    return this.get(id, userId);
  }

  async delete(userId: string, id: string): Promise<boolean> {
    const row = await this.owned(userId, id);
    await this.repo.transaction((tx) => this.repo.delete(tx, row));
    return true;
  }

  async add(
    userId: string,
    id: string,
    ref: WorkRef,
  ): Promise<CollectionModel> {
    const row = await this.owned(userId, id);
    await this.repo.transaction(async (tx) => {
      await this.repo.lock(tx, id);
      if (await this.repo.has(id, ref)) return;
      const count = await this.repo.itemCount(id, tx);
      await this.checkItems(row.type as CollectionType, [ref], count + 1);
      await this.repo.append(tx, id, [ref]);
      await this.repo.update(id, {}, tx);
    });
    return this.get(id, userId);
  }

  async remove(
    userId: string,
    id: string,
    ref: WorkRef,
  ): Promise<CollectionModel> {
    await this.owned(userId, id);
    await this.repo.transaction(async (tx) => {
      await this.repo.lock(tx, id);
      if (await this.repo.remove(tx, id, ref))
        await this.repo.update(id, {}, tx);
    });
    return this.get(id, userId);
  }

  async move(
    userId: string,
    id: string,
    ref: WorkRef,
    position: number,
  ): Promise<CollectionModel> {
    await this.owned(userId, id);
    const moved = await this.repo.transaction(async (tx) => {
      await this.repo.lock(tx, id);
      const moved = await this.repo.move(tx, id, ref, position);
      if (moved) await this.repo.update(id, {}, tx);
      return moved;
    });
    if (!moved) notFound('That work is not in this collection');
    return this.get(id, userId);
  }

  /** Likes a collection the member can see, or takes the like back. */
  async setLike(
    userId: string,
    id: string,
    on: boolean,
  ): Promise<CollectionModel> {
    const row = await this.find(id, userId);
    if (!row) notFound('No such collection');
    const ref = { kind: row.type, id };
    if (on) await this.reactions.add('likes', userId, ref);
    else await this.reactions.remove('likes', userId, ref);
    return this.view(row, userId);
  }

  /** The member's own collection; anyone else's is not found. */
  private async owned(userId: string, id: string): Promise<CollectionRow> {
    const row = await this.find(id, userId);
    return row && row.ownerId === userId ? row : notFound('No such collection');
  }

  /** Works the type holds, that exist, without going over the limit. */
  private async checkItems(
    type: CollectionType,
    refs: readonly WorkRef[],
    total: number,
  ): Promise<void> {
    if (total > MAX_ITEMS)
      badInput(`A collection holds at most ${MAX_ITEMS} works`);
    const wrong = refs.find((r) => !KINDS_IN[type].includes(r.kind));
    if (wrong)
      badInput(
        type === CollectionType.PLAYLIST
          ? 'A playlist holds only music'
          : `A gallery can't hold ${wrong.kind}s`,
      );
    const [missing] = await this.works.missing(refs);
    if (missing) notFound(`No ${missing.kind} with id ${missing.id}`);
  }
}
