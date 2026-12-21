import { Injectable, Logger } from '@nestjs/common';
import type { PaintingSource } from '../painting-source.js';
import type {
  KeywordRef,
  PainterRef,
  ScrapedPainting,
  SourcePage,
  TermRef,
} from '../scraped.js';
import { SourceHttp } from '../source-http.js';
import {
  dimensionsFromText,
  museumRef,
  UNITED_STATES,
  yearsFrom,
} from './museum.js';
import {
  buildNgaIndex,
  NGA_INDEX_TTL_DAYS,
  type NgaIndex,
  NgaIndexStore,
  type NgaObject,
} from './nga-index.js';

const PAGE = 25;
const DAY_MS = 24 * 60 * 60 * 1000;

export const NGA = museumRef(
  'Q214867',
  { en: 'National Gallery of Art', ru: 'Национальная галерея искусства' },
  UNITED_STATES,
);

/**
 * The National Gallery of Art in Washington: no search API, but open data on GitHub. The
 * paintings are indexed once (see nga-index.ts) and looked up by the painter's Wikidata id.
 * Object ids are the ones Wikidata records as P4683; open-access images are CC0, by IIIF.
 */
@Injectable()
export class NgaSource implements PaintingSource {
  readonly id = 'nga';
  readonly authoritative = true;
  private readonly logger = new Logger(NgaSource.name);
  private index?: Promise<NgaIndex>;

  constructor(
    private readonly http: SourceHttp,
    private readonly store: NgaIndexStore,
  ) {}

  async paintingsBy(painter: PainterRef, cursor?: string): Promise<SourcePage> {
    if (!painter.wikidataId) return { items: [] };
    const index = await this.current();
    const ids = index.byArtist[painter.wikidataId] ?? [];
    const start = Number(cursor ?? 0) || 0;
    return {
      items: ids
        .slice(start, start + PAGE)
        .map((id) => index.objects[id])
        .filter((o): o is NgaObject => !!o)
        .map(toPainting),
      ...(start + PAGE < ids.length ? { next: String(start + PAGE) } : {}),
    };
  }

  /** The index from the store while it is fresh, else built from the CSVs and stored. */
  private current(): Promise<NgaIndex> {
    this.index ??= this.loadOrBuild().catch((error: unknown) => {
      this.index = undefined;
      throw error;
    });
    return this.index.then((index) => {
      if (Date.now() - Date.parse(index.builtAt) < NGA_INDEX_TTL_DAYS * DAY_MS)
        return index;
      this.index = undefined;
      return this.current();
    });
  }

  private async loadOrBuild(): Promise<NgaIndex> {
    const stored = await this.store.load();
    if (
      stored &&
      Date.now() - Date.parse(stored.builtAt) < NGA_INDEX_TTL_DAYS * DAY_MS
    )
      return stored;
    this.logger.log('Building the NGA paintings index from its open data');
    const index = await buildNgaIndex(this.http);
    await this.store.save(index);
    this.logger.log(
      `NGA index: ${Object.keys(index.objects).length} paintings`,
    );
    return index;
  }
}

export function toPainting(o: NgaObject): ScrapedPainting {
  const url = `https://www.nga.gov/collection/art-object-page.${o.id}.html`;
  const years = yearsFrom(o.begin, o.end, o.date);
  // "overall: 73 × 92 cm" or the painted surface; the first line in centimetres.
  const size = dimensionsFromText(
    o.dimensions.split('\n').find((l) => /overall/i.test(l)) ?? o.dimensions,
  );
  return {
    record: { source: 'nga', externalId: String(o.id), url },
    ...(o.wikidataId ? { wikidataId: o.wikidataId } : {}),
    titles: { en: o.title.trim() || `National Gallery of Art ${o.accession}` },
    ...(o.medium
      ? { media: { en: o.medium.charAt(0).toUpperCase() + o.medium.slice(1) } }
      : {}),
    ...(years ? { years } : {}),
    ...size,
    museum: NGA,
    ...(o.accession ? { inventoryNumber: o.accession } : {}),
    styles: o.styles.map((en): TermRef => ({ names: { en } })),
    keywords: [
      // NGA's terms are cased as they should be: "girl", "Provence".
      ...o.themes.map((en): KeywordRef => ({ names: { en }, weight: 6 })),
      ...o.keywords.map((en): KeywordRef => ({ names: { en }, weight: 4 })),
    ].filter(
      (k, i, all) => all.findIndex((x) => x.names.en === k.names.en) === i,
    ),
    ...(o.image
      ? {
          image: {
            url: `${o.image}/full/!3000,3000/0/default.jpg`,
            license: 'cc0' as const,
            credit: ['National Gallery of Art, Washington', o.credit]
              .filter(Boolean)
              .join(', '),
            pageUrl: url,
          },
        }
      : {}),
  };
}
