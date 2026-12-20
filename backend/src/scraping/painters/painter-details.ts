import type { Names } from '../../db/schema/index.js';
import type { ImageRef, Localized, SourceRecord, TermRef } from '../scraped.js';
import {
  freeLicense,
  itemIds,
  stringValue,
  texts,
  yearValue,
  type CommonsFile,
  type WikidataEntity,
} from '../wikidata/wikidata.client.js';

/** Everything step 1 keeps about a painter, from their Wikidata item. */
export interface PainterDetails {
  qid: string;
  names: Localized;
  birthYear?: number;
  deathYear?: number;
  countries: TermRef[];
  professions: TermRef[];
  movements: TermRef[];
  genres: TermRef[];
  portrait?: ImageRef;
  sources: SourceRecord[];
  /** Q-ids of their teachers (P1066 "student of") and of who influenced them (P737). */
  teachers: string[];
  influencedBy: string[];
  sitelinks: number;
}

/** A referenced item's names by language, and its ISO code when it is a country. */
export interface ItemLabel {
  names: Localized;
  iso?: string;
}

/**
 * Wikidata keeps a name shared by the Latin-script languages once, as "mul" (Albrecht Dürer
 * has no "en" label): it stands in for English when English has none.
 */
export function withMul(names: Record<string, string>): Localized {
  const { mul, ...rest } = names;
  return mul && !rest.en ? { ...rest, en: mul } : rest;
}

/** The items a painter's claims point to, whose labels are needed. */
export function referencedItems(entity: WikidataEntity): string[] {
  return ['P27', 'P106', 'P135', 'P136'].flatMap((p) => itemIds(entity, p));
}

/** The Commons file of their image (P18), if any. */
export function portraitFile(entity: WikidataEntity): string | undefined {
  return stringValue(entity, 'P18');
}

const MAX_PROFESSIONS = 6;

/**
 * Maps a painter's Wikidata item. Terms without an English label are left out (every lookup
 * needs one). The portrait only counts when Commons says it is public domain or CC0.
 */
export function toPainterDetails(
  entity: WikidataEntity,
  labels: ReadonlyMap<string, ItemLabel>,
  files: ReadonlyMap<string, CommonsFile>,
): PainterDetails {
  const term = (id: string): TermRef | undefined => {
    const label = labels.get(id);
    if (!label?.names.en) return undefined;
    return {
      wikidataId: id,
      names: label.names as Names,
      ...(label.iso ? { isoCode: label.iso } : {}),
    };
  };
  const terms = (property: string, max = Infinity) =>
    itemIds(entity, property)
      .map(term)
      .filter((t): t is TermRef => !!t)
      .slice(0, max);

  const file = portraitFile(entity);
  const found = file ? files.get(file) : undefined;
  const license = freeLicense(found?.license);

  const sitelinks = Object.entries(entity.sitelinks ?? {});
  const ulan = stringValue(entity, 'P245');
  const rkd = stringValue(entity, 'P650');
  const sources: SourceRecord[] = [
    {
      source: 'wikidata',
      externalId: entity.id,
      url: `https://www.wikidata.org/wiki/${entity.id}`,
    },
    ...sitelinks
      .filter(([site, link]) => /^[a-z]{2,3}wiki$/.test(site) && link.url)
      .map(([site, link]) => ({
        source: 'wikipedia',
        externalId: `${site.slice(0, -4)}:${link.title}`,
        url: link.url,
      })),
    ...(ulan
      ? [
          {
            source: 'ulan',
            externalId: ulan,
            url: `http://vocab.getty.edu/page/ulan/${ulan}`,
          },
        ]
      : []),
    ...(rkd
      ? [
          {
            source: 'rkd',
            externalId: rkd,
            url: `https://rkd.nl/explore/artists/${rkd}`,
          },
        ]
      : []),
  ];

  return {
    qid: entity.id,
    names: withMul(texts(entity.labels)),
    birthYear: yearValue(entity, 'P569'),
    deathYear: yearValue(entity, 'P570'),
    countries: terms('P27'),
    professions: terms('P106', MAX_PROFESSIONS),
    movements: terms('P135'),
    genres: terms('P136'),
    ...(found && license
      ? {
          portrait: {
            url: found.url,
            license,
            credit: found.artist ?? found.credit,
            pageUrl: found.pageUrl,
          },
        }
      : {}),
    sources,
    teachers: itemIds(entity, 'P1066'),
    influencedBy: itemIds(entity, 'P737'),
    sitelinks: Object.keys(entity.sitelinks ?? {}).length,
  };
}
