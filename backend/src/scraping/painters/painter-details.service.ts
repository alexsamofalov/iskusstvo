import { Injectable } from '@nestjs/common';
import { CatalogLocales } from '../catalog-locales.js';
import { WikidataClient } from '../wikidata/wikidata.client.js';
import {
  portraitFile,
  referencedItems,
  toPainterDetails,
  type PainterDetails,
} from './painter-details.js';

/** Fetches painters' details from Wikidata and Commons, a batch of up to 50 at a time. */
@Injectable()
export class PainterDetailsService {
  constructor(
    private readonly wikidata: WikidataClient,
    private readonly locales: CatalogLocales,
  ) {}

  catalogLocales(): Promise<string[]> {
    return this.locales.list();
  }

  async fetch(qids: readonly string[]): Promise<PainterDetails[]> {
    const locales = await this.locales.list();
    const entities = await this.wikidata.entities(
      qids,
      'labels|descriptions|claims|sitelinks/urls',
      [...locales, 'mul'],
    );
    const items = [...entities.values()];
    const labels = await this.wikidata.labels(
      items.flatMap(referencedItems),
      locales,
    );
    const files = await this.wikidata.commonsFiles(
      items.map(portraitFile).filter((f): f is string => !!f),
    );
    return items.map((e) => toPainterDetails(e, labels, files));
  }

  /** Teachers and influences of these painters, as (painter, related) pairs. */
  async relations(qids: readonly string[]) {
    const entities = await this.wikidata.entities(qids, 'claims', []);
    const details = [...entities.values()].map((e) =>
      toPainterDetails(e, new Map(), new Map()),
    );
    return details.flatMap((d) => [
      ...d.teachers.map((related) => ({
        artist: d.qid,
        related,
        kind: 'teacher' as const,
      })),
      ...d.influencedBy.map((related) => ({
        artist: d.qid,
        related,
        kind: 'influence' as const,
      })),
    ]);
  }
}
