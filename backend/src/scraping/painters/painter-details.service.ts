import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE, type Database } from '../../db/db.module.js';
import { languages } from '../../db/schema/index.js';
import { WikidataClient } from '../wikidata/wikidata.client.js';
import {
  portraitFile,
  referencedItems,
  toPainterDetails,
  type ItemLabel,
  withMul,
  type PainterDetails,
} from './painter-details.js';

/** Fetches painters' details from Wikidata and Commons, a batch of up to 50 at a time. */
@Injectable()
export class PainterDetailsService {
  /** Labels of countries, occupations, movements, genres: shared by every painter. */
  private readonly labels = new Map<string, ItemLabel>();

  constructor(
    private readonly wikidata: WikidataClient,
    @Inject(DRIZZLE) private readonly db: Database,
  ) {}

  async catalogLocales(): Promise<string[]> {
    const rows = await this.db.select({ code: languages.code }).from(languages);
    return rows.map((r) => r.code);
  }

  async fetch(qids: readonly string[]): Promise<PainterDetails[]> {
    const locales = await this.catalogLocales();
    const entities = await this.wikidata.entities(
      qids,
      'labels|descriptions|claims|sitelinks/urls',
      [...locales, 'mul'],
    );
    const items = [...entities.values()];
    await this.loadLabels(items.flatMap(referencedItems), locales);
    const files = await this.wikidata.commonsFiles(
      items.map(portraitFile).filter((f): f is string => !!f),
    );
    return items.map((e) => toPainterDetails(e, this.labels, files));
  }

  /** Teachers and influences of these painters, as (painter, related) pairs. */
  async relations(qids: readonly string[]) {
    const entities = await this.wikidata.entities(qids, 'claims', []);
    const details = [...entities.values()].map((e) =>
      toPainterDetails(e, this.labels, new Map()),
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

  private async loadLabels(ids: string[], locales: string[]): Promise<void> {
    const missing = [...new Set(ids)].filter((id) => !this.labels.has(id));
    const langs = [...locales, 'mul'].map((l) => `"${l}"`).join(', ');
    for (let i = 0; i < missing.length; i += 200) {
      const values = missing
        .slice(i, i + 200)
        .map((q) => `wd:${q}`)
        .join(' ');
      const rows = await this.wikidata.sparql(`
        SELECT ?x ?label ?lang ?iso WHERE {
          VALUES ?x { ${values} }
          OPTIONAL { ?x rdfs:label ?label FILTER(lang(?label) IN (${langs})) BIND(lang(?label) AS ?lang) }
          OPTIONAL { ?x wdt:P297 ?iso }
        }`);
      for (const id of missing.slice(i, i + 200))
        this.labels.set(id, { names: {} });
      for (const r of rows) {
        const label = this.labels.get(r.x!)!;
        if (r.label && r.lang) label.names[r.lang] = r.label;
        if (r.iso) label.iso = r.iso;
      }
      for (const id of missing.slice(i, i + 200)) {
        const label = this.labels.get(id)!;
        label.names = withMul(label.names as Record<string, string>);
      }
    }
  }
}
