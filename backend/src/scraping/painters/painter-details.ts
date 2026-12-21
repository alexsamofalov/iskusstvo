import type { Names } from '../../db/schema/index.js';
import { regionOf } from './regions.js';
import type { ImageRef, Localized, SourceRecord, TermRef } from '../scraped.js';
import {
  freeLicense,
  itemIds,
  stringValue,
  texts,
  withMul,
  yearValue,
  type CommonsFile,
  type ItemLabel,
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

/**
 * Puts the painter's present-day country (the one the list chose: see voteCountry) first,
 * named in every catalog language. Matched by ISO code, so an existing country is reused.
 */
export function withCountry(
  details: PainterDetails,
  iso: string | undefined,
  locales: readonly string[],
): PainterDetails {
  // Only present-day countries of the region map: Intl names ZZ "Unknown Region", and would
  // call the Soviet Union (SU) "Russia".
  if (!iso || iso.toUpperCase() === 'SU' || regionOf(iso) === 'unknown')
    return details;
  const names = Object.fromEntries(
    locales.flatMap((locale) => {
      const name = new Intl.DisplayNames([locale], {
        type: 'region',
        fallback: 'none',
      }).of(iso);
      return name ? [[locale, name]] : [];
    }),
  );
  // A code Intl doesn't know leaves the Wikidata citizenships as they are.
  if (!names.en) return details;
  const rest = details.countries.filter(
    (c) => c.isoCode?.toUpperCase() !== iso.toUpperCase(),
  );
  return {
    ...details,
    countries: [{ isoCode: iso, names: names as Names }, ...rest],
  };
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

/** A person's ids in other databases that become source records: art and music ones. */
const PERSON_IDS = [
  {
    property: 'P245',
    source: 'ulan',
    url: (id: string) => `http://vocab.getty.edu/page/ulan/${id}`,
  },
  {
    property: 'P650',
    source: 'rkd',
    url: (id: string) => `https://rkd.nl/explore/artists/${id}`,
  },
  {
    property: 'P434',
    source: 'musicbrainz',
    url: (id: string) => `https://musicbrainz.org/artist/${id}`,
  },
  {
    property: 'P839',
    source: 'imslp',
    url: (id: string) =>
      encodeURI(`https://imslp.org/wiki/${id.replaceAll(' ', '_')}`),
  },
];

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
    ...PERSON_IDS.flatMap(({ property, source, url }) => {
      const id = stringValue(entity, property);
      return id ? [{ source, externalId: id, url: url(id) }] : [];
    }),
  ];

  return {
    qid: entity.id,
    names: withMul(texts(entity.labels)),
    birthYear: yearValue(entity, 'P569'),
    deathYear: yearValue(entity, 'P570'),
    // Citizenships of present-day countries: "Kingdom of France" or "Duchy of Bavaria" tell a
    // reader less than the modern country the list gives (see withCountry).
    countries: terms('P27').filter((t) => t.isoCode),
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
