import { Inject, Injectable } from '@nestjs/common';
import { asc, inArray } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../../db/db.module.js';
import { sourcesOf, type SourceOwner } from '../shared/links.js';
import { groupBy, strip } from '../shared/query-helpers.js';

export interface SourceRow {
  source: string;
  externalId: string;
  url: string | null;
}

/** Where catalog rows came from: the records of Wikidata, museums, Wikipedia… */
@Injectable()
export class SourcesRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /** Each owner's sources, by source name then external id. */
  async sourcesBy(
    owner: SourceOwner,
    ownerIds: readonly string[],
  ): Promise<Map<string, SourceRow[]>> {
    const table = sourcesOf(owner);
    const rows = await this.db
      .select({
        ownerId: table.ownerId,
        source: table.source,
        externalId: table.externalId,
        url: table.url,
      })
      .from(table)
      .where(inArray(table.ownerId, [...ownerIds]))
      .orderBy(asc(table.source), asc(table.externalId));
    return groupBy(ownerIds, rows, (row) => row.ownerId, strip('ownerId'));
  }
}
