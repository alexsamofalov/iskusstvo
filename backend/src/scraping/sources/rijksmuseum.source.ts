import { Injectable } from '@nestjs/common';
import type { ImageLicense } from '../../db/schema/index.js';
import type { PaintingSource } from '../painting-source.js';
import type {
  Localized,
  PainterRef,
  ScrapedPainting,
  SourcePage,
} from '../scraped.js';
import { SourceHttp } from '../source-http.js';
import { museumRef, NETHERLANDS, qidOf, sameArtist } from './museum.js';

const SEARCH = 'https://data.rijksmuseum.nl/search/collection';
const INTERVAL_MS = 500;
/** Objects read per call; a search page holds up to 100. */
const SCAN = 20;
const ACCEPT = { accept: 'application/ld+json' };

/** Getty AAT ids the Linked Art records use. */
const AAT = {
  english: 'http://vocab.getty.edu/aat/300388277',
  dutch: 'http://vocab.getty.edu/aat/300388256',
  title: 'http://vocab.getty.edu/aat/300417200',
  objectNumber: 'http://vocab.getty.edu/aat/300312355',
  description: 'http://vocab.getty.edu/aat/300435452',
  material: 'http://vocab.getty.edu/aat/300435429',
  height: 'http://vocab.getty.edu/aat/300055644',
  width: 'http://vocab.getty.edu/aat/300055647',
  centimetre: 'http://vocab.getty.edu/aat/300379098',
} as const;

const LICENSES: Record<string, ImageLicense> = {
  'https://creativecommons.org/publicdomain/mark/1.0/': 'pd',
  'https://creativecommons.org/publicdomain/zero/1.0/': 'cc0',
};

export const RIJKSMUSEUM = museumRef(
  'Q190804',
  { en: 'Rijksmuseum', ru: 'Рейксмюсеум' },
  NETHERLANDS,
);

interface Ref {
  id?: string;
  type?: string;
  classified_as?: Ref[];
  equivalent?: Ref[];
  notation?: { '@language': string; '@value': string }[];
  language?: Ref[];
  content?: string;
}

interface Dimension extends Ref {
  unit?: Ref;
  value?: string | number;
}

export interface RijksObject extends Ref {
  identified_by?: Ref[];
  referred_to_by?: Ref[];
  dimension?: Dimension[];
  produced_by?: {
    timespan?: {
      begin_of_the_begin?: string;
      end_of_the_end?: string;
      identified_by?: Ref[];
    };
    part?: { carried_out_by?: Ref[] }[];
  };
  subject_of?: {
    digitally_carried_by?: { access_point?: Ref[]; referred_to_by?: Ref[] }[];
  }[];
}

/**
 * The Rijksmuseum's Linked Art data: a search for the painter's paintings, then each object
 * (by its id, the one Wikidata records as P13234). The artist must be the painter by Wikidata
 * id or Getty ULAN; titles, medium and descriptions come in English and Dutch. Images are
 * public domain, served by IIIF to fit 3000 px (IIIF 3 refuses to upscale a smaller one).
 */
@Injectable()
export class RijksmuseumSource implements PaintingSource {
  readonly id = 'rijksmuseum';
  readonly authoritative = true;

  constructor(private readonly http: SourceHttp) {}

  async paintingsBy(painter: PainterRef, cursor?: string): Promise<SourcePage> {
    const name = painter.names.en;
    if (!name) return { items: [] };
    // The cursor is a search page and a position in it.
    const [pageUrl, offsetText] = cursor
      ? [
          cursor.slice(0, cursor.lastIndexOf('#')),
          cursor.slice(cursor.lastIndexOf('#') + 1),
        ]
      : [
          `${SEARCH}?${new URLSearchParams({ creator: name, type: 'painting', imageAvailable: 'true' })}`,
          '0',
        ];
    if (!pageUrl.startsWith(`${SEARCH}?`)) return { items: [] };
    const page = await this.http.json<{ orderedItems?: Ref[]; next?: Ref }>(
      pageUrl,
      {
        intervalMs: INTERVAL_MS,
        headers: ACCEPT,
      },
    );
    const ids = (page.orderedItems ?? [])
      .map((i) => i.id)
      .filter((i): i is string => !!i);
    const offset = Number(offsetText) || 0;
    const items: ScrapedPainting[] = [];
    for (const id of ids.slice(offset, offset + SCAN)) {
      const object = await this.http.json<RijksObject>(id, {
        intervalMs: INTERVAL_MS,
        headers: ACCEPT,
      });
      if (byPainter(painter, object)) items.push(toPainting(object));
    }
    const next =
      offset + SCAN < ids.length
        ? `${pageUrl}#${offset + SCAN}`
        : page.next?.id
          ? `${page.next.id}#0`
          : undefined;
    return { items, ...(next ? { next } : {}) };
  }
}

function byPainter(painter: PainterRef, o: RijksObject): boolean {
  const makers = (o.produced_by?.part ?? []).flatMap(
    (p) => p.carried_out_by ?? [],
  );
  return makers.some((m) => {
    const equivalents = (m.equivalent ?? []).map((e) => e.id ?? '');
    const ulan = equivalents
      .find((e) => e.includes('/ulan/'))
      ?.split('/')
      .pop();
    if (ulan && painter.sourceIds.ulan) return ulan === painter.sourceIds.ulan;
    return sameArtist(painter, {
      qids: equivalents.filter((e) => e.includes('wikidata.org')).map(qidOf),
      name: notation(m, 'en'),
    });
  });
}

export function toPainting(o: RijksObject): ScrapedPainting {
  const id = (o.id ?? '').split('/').pop()!;
  const objectNumber = (o.identified_by ?? []).find(
    (i) => i.type === 'Identifier' && has(i, AAT.objectNumber),
  )?.content;
  const titles = texts(
    (o.identified_by ?? []).filter(
      (i) => i.type === 'Name' && has(i, AAT.title),
    ),
  );
  // Some "descriptions" are only catalogue numbers: "Van Gogh oeuvre cat.nr. F 291, JH 1314".
  const descriptions = texts(
    (o.referred_to_by ?? []).filter(
      (r) =>
        has(r, AAT.description) &&
        !/^[^.]{0,30}\bcat\.?\s*n/i.test(r.content ?? ''),
    ),
  );
  const media = texts(
    (o.referred_to_by ?? []).filter((r) => has(r, AAT.material)),
  );
  const size = (kind: string) => {
    const d = (o.dimension ?? []).find(
      (x) =>
        x.unit?.id === AAT.centimetre &&
        (x.classified_as ?? []).some((c) =>
          (c.equivalent ?? []).some((e) => e.id === kind),
        ),
    );
    const cm = Number(d?.value);
    return cm > 0 ? cm : undefined;
  };
  const [heightCm, widthCm] = [size(AAT.height), size(AAT.width)];
  const span = o.produced_by?.timespan;
  const from = yearOf(span?.begin_of_the_begin);
  const to = yearOf(span?.end_of_the_end);
  const display = (span?.identified_by ?? [])
    .map((n) => n.content ?? '')
    .join(' ');
  const image = (o.subject_of ?? [])
    .flatMap((s) => s.digitally_carried_by ?? [])
    .map((c) => ({
      url: c.access_point?.[0]?.id,
      license:
        LICENSES[
          (c.referred_to_by ?? [])
            .map((r) => r.content ?? '')
            .find((u) => LICENSES[u]) ?? ''
        ],
    }))
    .find((c) => c.url?.includes('/iiif.') && c.license);
  const url = objectNumber
    ? `https://www.rijksmuseum.nl/en/collection/${objectNumber}`
    : `https://id.rijksmuseum.nl/${id}`;
  return {
    record: { source: 'rijksmuseum', externalId: id, url },
    titles: Object.keys(titles).length
      ? titles
      : { en: `Rijksmuseum ${objectNumber ?? id}` },
    ...(Object.keys(descriptions).length ? { descriptions } : {}),
    ...(Object.keys(media).length ? { media } : {}),
    ...(from !== undefined && to !== undefined && from <= to
      ? {
          years: {
            from,
            to,
            ...(/\bc(?:a)?\.|circa/i.test(display) ? { circa: true } : {}),
          },
        }
      : {}),
    ...(heightCm && widthCm ? { heightCm, widthCm } : {}),
    museum: RIJKSMUSEUM,
    ...(objectNumber ? { inventoryNumber: objectNumber } : {}),
    ...(image
      ? {
          image: {
            url: image.url!.replace('/full/max/', '/full/!3000,3000/'),
            license: image.license!,
            credit: 'Rijksmuseum, Amsterdam',
            pageUrl: url,
          },
        }
      : {}),
  };
}

const has = (r: Ref, type: string) =>
  (r.classified_as ?? []).some((c) => c.id === type);
const notation = (r: Ref, lang: string) =>
  r.notation?.find((n) => n['@language'] === lang)?.['@value'];
const yearOf = (iso: string | undefined) => {
  const m = /^(-?\d{1,4})-/.exec(iso ?? '');
  return m ? Number(m[1]) : undefined;
};

/** The first text in English and in Dutch. */
function texts(refs: Ref[]): Localized {
  const out: Localized = {};
  for (const r of refs) {
    const lang =
      r.language?.[0]?.id === AAT.english
        ? 'en'
        : r.language?.[0]?.id === AAT.dutch
          ? 'nl'
          : undefined;
    if (lang && r.content && !out[lang]) out[lang] = r.content.trim();
  }
  return out;
}
