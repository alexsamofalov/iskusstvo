import { Inject, Injectable } from '@nestjs/common';
import { inArray } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import { DRIZZLE, type Database } from '../../db/db.module.js';
import {
  artists,
  musicTracks,
  novels,
  paintings,
  poems,
} from '../../db/schema/index.js';
import { toArtistModel } from '../artists/artist.mapper.js';
import { ArtistsLoaders } from '../artists/artists.loaders.js';
import { LiteratureLoaders } from '../literature/literature.loaders.js';
import { toWorkModel } from '../literature/literature.mapper.js';
import { toTrackModel } from '../music/music-track.mapper.js';
import { MusicLoaders } from '../music/music.loaders.js';
import { toPaintingModel } from '../paintings/painting.mapper.js';
import { PaintingsLoaders } from '../paintings/paintings.loaders.js';
import {
  isUuid,
  KIND,
  WorkKind,
  type WorkItemValue,
  type WorkRef,
} from './works.model.js';

/** The table of each kind, to check that an item exists. */
const TABLES: Record<WorkKind, PgTable & { id: PgColumn }> = {
  [WorkKind.PAINTING]: paintings,
  [WorkKind.TRACK]: musicTracks,
  [WorkKind.POEM]: poems,
  [WorkKind.NOVEL]: novels,
  [WorkKind.ARTIST]: artists,
};

/**
 * Catalog items by kind and id, for what members keep (likes, favorites, galleries,
 * playlists): it checks they exist and loads them as the catalog's own GraphQL types, batched
 * per request by each feature's loaders.
 */
@Injectable()
export class WorksService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly paintings: PaintingsLoaders,
    private readonly music: MusicLoaders,
    private readonly literature: LiteratureLoaders,
    private readonly artists: ArtistsLoaders,
  ) {}

  /** The refs whose item doesn't exist, in the order given. */
  async missing(refs: readonly WorkRef[]): Promise<WorkRef[]> {
    const found = new Set<string>();
    const kinds = [...new Set(refs.map((r) => r.kind))];
    await Promise.all(
      kinds.map(async (kind) => {
        const table = TABLES[kind];
        const ids = refs
          .filter((r) => r.kind === kind && isUuid(r.id))
          .map((r) => r.id);
        if (!ids.length) return;
        const rows = await this.db
          .select({ id: table.id })
          .from(table)
          .where(inArray(table.id, ids));
        for (const row of rows) found.add(`${kind}:${row.id as string}`);
      }),
    );
    return refs.filter((r) => !found.has(`${r.kind}:${r.id}`));
  }

  /** Each ref's item, or null when it's gone; in the order given. */
  load(
    ctx: object,
    locale: string,
    refs: readonly WorkRef[],
  ): Promise<(WorkItemValue | null)[]> {
    return Promise.all(refs.map((ref) => this.one(ctx, locale, ref)));
  }

  private async one(
    ctx: object,
    locale: string,
    { kind, id }: WorkRef,
  ): Promise<WorkItemValue | null> {
    const tag = <T extends object>(model: T) =>
      Object.assign(model, { [KIND]: kind }) as T & { [KIND]: WorkKind };
    switch (kind) {
      case WorkKind.PAINTING: {
        const row = await this.paintings.for(ctx, locale).byId.load(id);
        return row && tag(toPaintingModel(row, locale));
      }
      case WorkKind.TRACK: {
        const row = await this.music.for(ctx, locale).byId.load(id);
        return row && tag(toTrackModel(row, locale));
      }
      case WorkKind.POEM:
      case WorkKind.NOVEL: {
        const row = await this.literature
          .for(ctx, locale)
          .works(kind)
          .byId.load(id);
        return row && tag(toWorkModel(row, locale));
      }
      case WorkKind.ARTIST: {
        const row = await this.artists.for(ctx, locale).byId.load(id);
        return row && tag(toArtistModel(row, locale));
      }
    }
  }
}
