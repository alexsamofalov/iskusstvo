import { Injectable } from '@nestjs/common';
import type { PaintingSource } from '../painting-source.js';
import type { PainterRef, ScrapedPainting, SourcePage } from '../scraped.js';
import { SourceHttp, SourceHttpError } from '../source-http.js';
import {
  dimensionsFromText,
  museumRef,
  qidOf,
  sameArtist,
  tagKeyword,
  UNITED_STATES,
  yearsFrom,
} from './museum.js';

const API = 'https://collectionapi.metmuseum.org/public/collection';
/**
 * The Met asks for at most 80 requests a second, but its firewall (Imperva) blocked us at 4
 * a second, three times in half an hour of bulk scraping: one a second.
 */
const INTERVAL_MS = 1000;
/** Objects looked at per page: a search for a name also finds works about the painter. */
const SCAN = 20;
/** Paintings only: the catalog holds no prints, drawings or photographs. */
const KINDS = /^Paintings/;

export const MET = museumRef(
  'Q160236',
  { en: 'Metropolitan Museum of Art', ru: 'Метрополитен-музей' },
  UNITED_STATES,
);

export interface MetObject {
  objectID: number;
  isPublicDomain: boolean;
  primaryImage?: string;
  accessionNumber?: string;
  title?: string;
  classification?: string;
  artistRole?: string;
  artistDisplayName?: string;
  artistBeginDate?: string;
  artistWikidata_URL?: string;
  constituents?:
    { role?: string; name?: string; constituentWikidata_URL?: string }[] | null;
  objectDate?: string;
  objectBeginDate?: number;
  objectEndDate?: number;
  medium?: string;
  dimensions?: string;
  measurements?:
    | {
        elementName?: string;
        elementMeasurements?: { Height?: number; Width?: number };
      }[]
    | null;
  creditLine?: string;
  objectURL?: string;
  objectWikidata_URL?: string;
  tags?: { term: string; Wikidata_URL?: string }[] | null;
}

/**
 * The Metropolitan Museum of Art's open access API: some 14,000 public-domain paintings and
 * prints, CC0. The search finds a painter's objects by name; an object counts when the Met
 * links its artist to the painter's Wikidata item (or, without one, by name). The cursor is a
 * position in the search results.
 */
@Injectable()
export class MetSource implements PaintingSource {
  readonly id = 'met';
  readonly authoritative = true;

  constructor(private readonly http: SourceHttp) {}

  async paintingsBy(painter: PainterRef, cursor?: string): Promise<SourcePage> {
    const name = painter.names.en;
    if (!name) return { items: [] };
    const params = new URLSearchParams({
      artistOrCulture: 'true',
      hasImages: 'true',
      q: name,
    });
    const search = await this.http.json<{ objectIDs: number[] | null }>(
      `${API}/v1.1/search?${params}`,
      { intervalMs: INTERVAL_MS },
    );
    const ids = search.objectIDs ?? [];
    const start = Number(cursor ?? 0);
    const items: ScrapedPainting[] = [];
    for (const id of ids.slice(start, start + SCAN)) {
      // The search still lists objects the Met has since removed: skip those, not the page.
      const object = await this.http
        .json<MetObject>(`${API}/v1/objects/${id}`, {
          intervalMs: INTERVAL_MS,
        })
        .catch((error: unknown) => {
          if (error instanceof SourceHttpError && error.status === 404)
            return undefined;
          throw error;
        });
      if (!object) continue;
      const ours = sameArtist(painter, {
        qids: [
          qidOf(object.artistWikidata_URL),
          ...(object.constituents ?? [])
            .filter((c) => !c.role || c.role === 'Artist')
            .map((c) => qidOf(c.constituentWikidata_URL)),
        ],
        name: object.artistDisplayName,
        birthYear: Number(object.artistBeginDate) || null,
      });
      if (ours && KINDS.test(object.classification ?? ''))
        items.push(toPainting(object));
    }
    return {
      items,
      ...(start + SCAN < ids.length ? { next: String(start + SCAN) } : {}),
    };
  }
}

export function toPainting(o: MetObject): ScrapedPainting {
  const overall = (o.measurements ?? []).find(
    (m) => m.elementName === 'Overall',
  )?.elementMeasurements;
  const size =
    overall?.Height && overall.Width
      ? { heightCm: round(overall.Height), widthCm: round(overall.Width) }
      : dimensionsFromText(o.dimensions);
  const url =
    o.objectURL ??
    `https://www.metmuseum.org/art/collection/search/${o.objectID}`;
  const wikidataId = qidOf(o.objectWikidata_URL);
  const years = yearsFrom(o.objectBeginDate, o.objectEndDate, o.objectDate);
  return {
    record: { source: 'met', externalId: String(o.objectID), url },
    ...(wikidataId ? { wikidataId } : {}),
    titles: { en: o.title?.trim() || `Met ${o.objectID}` },
    ...(o.medium ? { media: { en: o.medium } } : {}),
    ...(years ? { years } : {}),
    ...size,
    museum: MET,
    ...(o.accessionNumber ? { inventoryNumber: o.accessionNumber } : {}),
    keywords: (o.tags ?? []).map((t) =>
      tagKeyword(t.term, qidOf(t.Wikidata_URL), 5),
    ),
    ...(o.isPublicDomain && o.primaryImage
      ? {
          image: {
            url: o.primaryImage,
            license: 'cc0' as const,
            credit: ['The Metropolitan Museum of Art', o.creditLine]
              .filter(Boolean)
              .join(', '),
            pageUrl: url,
          },
        }
      : {}),
  };
}

const round = (cm: number) => Math.round(cm * 10) / 10;
