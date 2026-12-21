import { Injectable } from '@nestjs/common';
import type { Names } from '../../db/schema/index.js';
import { CatalogLocales } from '../catalog-locales.js';
import type { PaintingSource } from '../painting-source.js';
import type {
  KeywordRef,
  Localized,
  MuseumRef,
  PainterRef,
  ScrapedPainting,
  SourcePage,
  SourceRecord,
  TermRef,
  YearsRef,
} from '../scraped.js';
import {
  ARTWORK_TYPES,
  CIRCA,
  LENGTH_UNITS,
  MUSEUM_ID_PROPERTIES,
  PAINTING_SURFACE,
  PRIVATE_COLLECTION,
  SUPPORT_NAMES,
} from '../wikidata/vocabulary.js';
import {
  freeLicense,
  itemIds,
  stringValue,
  texts,
  WikidataClient,
  withMul,
  type Claim,
  type CommonsFile,
  type ItemLabel,
  type WikidataEntity,
} from '../wikidata/wikidata.client.js';

const PAGE = 25;
/** Depicted things kept per painting: a crowd scene lists dozens. */
const MAX_DEPICTS = 15;

/** Keyword weights: what a painting is (genre) tells more than what is in it. */
const WEIGHTS = { genre: 8, subject: 7, depicts: 5 };

/**
 * Paintings from Wikidata: the painter's works that have an image, most notable (most
 * Wikipedia articles) first. Wikidata knows the most about the most paintings (titles in many
 * languages, genre, movement, what they depict, where they hang) and the museums' own ids, so
 * the museum sources' records merge into the same paintings.
 */
@Injectable()
export class WikidataSource implements PaintingSource {
  readonly id = 'wikidata';
  readonly authoritative = false;

  constructor(
    private readonly wikidata: WikidataClient,
    private readonly locales: CatalogLocales,
  ) {}

  async paintingsBy(painter: PainterRef, cursor?: string): Promise<SourcePage> {
    if (!painter.wikidataId) return { items: [] };
    const offset = Number(cursor ?? 0);
    const rows = await this.wikidata.sparql(`
      SELECT ?p (MAX(?links) AS ?n) WHERE {
        VALUES ?type { ${ARTWORK_TYPES.map((q) => `wd:${q}`).join(' ')} }
        ?p wdt:P170 wd:${painter.wikidataId} ; wdt:P31 ?type ; wdt:P18 [] ;
           wikibase:sitelinks ?links .
      } GROUP BY ?p ORDER BY DESC(?n) ?p LIMIT ${PAGE + 1} OFFSET ${offset}`);
    const ids = rows.slice(0, PAGE).map((r) => r.p!);
    if (!ids.length) return { items: [] };

    const locales = await this.locales.list();
    const entities = [
      ...(
        await this.wikidata.entities(ids, 'labels|descriptions|claims', [
          ...locales,
          'mul',
        ])
      ).values(),
    ];
    const labels = await this.labelsFor(entities, locales);
    const files = await this.wikidata.commonsFiles(
      entities
        .map((e) => stringValue(e, 'P18'))
        .filter((f): f is string => !!f),
    );
    return {
      items: entities.map((e) =>
        toScrapedPainting(e, painter.wikidataId!, labels, files),
      ),
      ...(rows.length > PAGE ? { next: String(offset + PAGE) } : {}),
    };
  }

  /** Labels of what the paintings point to, and of the countries their museums are in. */
  private async labelsFor(entities: WikidataEntity[], locales: string[]) {
    const ids = entities.flatMap((e) =>
      ['P186', 'P195', 'P135', 'P136', 'P921', 'P180'].flatMap((p) =>
        itemIds(e, p),
      ),
    );
    const labels = new Map(await this.wikidata.labels(ids, locales));
    const countries = [...labels.values()]
      .map((l) => l.country)
      .filter((c): c is string => !!c);
    for (const [id, label] of await this.wikidata.labels(countries, locales))
      labels.set(id, label);
    return labels;
  }
}

/** Maps a painting's item; terms without an English name are left out (lookups need one). */
export function toScrapedPainting(
  e: WikidataEntity,
  painterQid: string,
  labels: ReadonlyMap<string, ItemLabel>,
  files: ReadonlyMap<string, CommonsFile>,
): ScrapedPainting {
  const term = (id: string): TermRef | undefined => {
    const label = labels.get(id);
    if (!label?.names.en) return undefined;
    return {
      wikidataId: id,
      names: label.names as Names,
      ...(label.iso ? { isoCode: label.iso } : {}),
    };
  };
  const keywords = (
    property: string,
    weight: number,
    max = Infinity,
  ): KeywordRef[] =>
    itemIds(e, property)
      .map(term)
      .filter((t): t is TermRef => !!t)
      .slice(0, max)
      .map((t) => ({ ...t, weight }));

  const file = stringValue(e, 'P18');
  const found = file ? files.get(file) : undefined;
  const license = freeLicense(found?.license);
  const museum = museumOf(e, labels, term);
  const others = itemIds(e, 'P170').filter((q) => q !== painterQid);

  return {
    record: {
      source: 'wikidata',
      externalId: e.id,
      url: `https://www.wikidata.org/wiki/${e.id}`,
    },
    sameAs: sameAs(e),
    wikidataId: e.id,
    titles: titles(e),
    descriptions: texts(e.descriptions),
    media: media(e, labels),
    years: years(e),
    widthCm: lengthCm(e, 'P2049'),
    heightCm: lengthCm(e, 'P2048'),
    ...(museum
      ? { museum: museum.ref, inventoryNumber: museum.inventoryNumber }
      : {}),
    ...(others.length
      ? { artists: others.map((wikidataId) => ({ wikidataId })) }
      : {}),
    styles: itemIds(e, 'P135')
      .map(term)
      .filter((t): t is TermRef => !!t),
    keywords: [
      ...keywords('P136', WEIGHTS.genre),
      ...keywords('P921', WEIGHTS.subject),
      ...keywords('P180', WEIGHTS.depicts, MAX_DEPICTS),
    ],
    ...(found && license
      ? {
          image: {
            url: found.url,
            license,
            credit: found.artist ?? found.credit,
            pageUrl: found.pageUrl,
          },
        }
      : {}),
  };
}

/** Labels, else the title (P1476, a text in its own language). */
function titles(e: WikidataEntity): Localized {
  const labels = withMul(texts(e.labels));
  if (Object.keys(labels).length) return labels;
  const out: Record<string, string> = {};
  for (const c of e.claims?.P1476 ?? []) {
    const v = c.mainsnak.datavalue?.value as unknown as {
      text?: string;
      language?: string;
    };
    if (v?.text && v.language && !out[v.language]) out[v.language] = v.text;
  }
  return out;
}

/** The museum ids Wikidata keeps for this painting. */
function sameAs(e: WikidataEntity): SourceRecord[] {
  return Object.entries(MUSEUM_ID_PROPERTIES).flatMap(([source, property]) => {
    const externalId = stringValue(e, property);
    return externalId ? [{ source, externalId }] : [];
  });
}

const timeOf = (snak: Claim['mainsnak'] | undefined) => {
  const v = snak?.datavalue?.value;
  if (typeof v !== 'object' || v === null || !('time' in v)) return undefined;
  const m = /^([+-])(\d+)-/.exec(v.time);
  return m
    ? { year: (m[1] === '-' ? -1 : 1) * Number(m[2]), precision: v.precision }
    : undefined;
};

/**
 * Inception (P571): a year, or a span from a decade or century, or from the earliest and
 * latest dates (P1319, P1326); "circa" from sourcing circumstances (P1480) or a vague date.
 */
export function years(e: WikidataEntity): YearsRef | undefined {
  const claims = (e.claims?.P571 ?? []).filter((c) => c.rank !== 'deprecated');
  claims.sort(
    (a, b) => Number(b.rank === 'preferred') - Number(a.rank === 'preferred'),
  );
  const claim = claims[0];
  if (!claim) return undefined;
  const circa = (claim.qualifiers?.P1480 ?? []).some(
    (q) => (q.datavalue?.value as { id?: string } | undefined)?.id === CIRCA,
  );
  const earliest = timeOf(claim.qualifiers?.P1319?.[0]);
  const latest = timeOf(claim.qualifiers?.P1326?.[0]);
  const t = timeOf(claim.mainsnak);
  if (earliest && latest && earliest.year <= latest.year)
    return {
      from: earliest.year,
      to: latest.year,
      ...(circa ? { circa } : {}),
    };
  if (!t) return undefined;
  if (t.precision >= 9)
    return { from: t.year, to: t.year, ...(circa ? { circa } : {}) };
  // Decade (8) or century (7): Wikidata writes the century 1601–1700 as +1700.
  if (t.precision === 8) {
    const from = Math.floor(t.year / 10) * 10;
    return { from, to: from + 9, circa: true };
  }
  if (t.precision === 7) {
    const from = (Math.ceil(t.year / 100) - 1) * 100 + 1;
    return { from, to: from + 99, circa: true };
  }
  return undefined;
}

/** A height or width in centimetres, rounded to a millimetre; unknown units are left out. */
export function lengthCm(
  e: WikidataEntity,
  property: string,
): number | undefined {
  for (const c of e.claims?.[property] ?? []) {
    if (c.rank === 'deprecated') continue;
    const v = c.mainsnak.datavalue?.value;
    if (typeof v !== 'object' || v === null || !('amount' in v)) continue;
    const perUnit = LENGTH_UNITS[v.unit.split('/').pop() ?? ''];
    const amount = Number(v.amount);
    if (perUnit && amount > 0) return Math.round(amount * perUnit * 10) / 10;
  }
  return undefined;
}

/**
 * "oil paint on canvas" from the materials (P186), the support being the one that applies to
 * the painting surface. English reads as a phrase; other languages list the materials.
 */
export function media(
  e: WikidataEntity,
  labels: ReadonlyMap<string, ItemLabel>,
): Localized {
  const claims = (e.claims?.P186 ?? []).filter((c) => c.rank !== 'deprecated');
  const idOf = (c: Claim) =>
    (c.mainsnak.datavalue?.value as { id?: string } | undefined)?.id;
  const marked = (c: Claim) =>
    (c.qualifiers?.P518 ?? []).some(
      (q) =>
        (q.datavalue?.value as { id?: string } | undefined)?.id ===
        PAINTING_SURFACE,
    );
  // Without a material marked as the surface, the ones named like supports are.
  const anyMarked = claims.some(marked);
  const isSurface = (c: Claim) =>
    anyMarked
      ? marked(c)
      : SUPPORT_NAMES.test(labels.get(idOf(c) ?? '')?.names.en ?? '');
  const paints = claims
    .filter((c) => !isSurface(c))
    .map(idOf)
    .filter((x): x is string => !!x);
  const surfaces = claims
    .filter(isSurface)
    .map(idOf)
    .filter((x): x is string => !!x);
  if (!paints.length && !surfaces.length) return {};
  const locales = new Set(
    [...paints, ...surfaces].flatMap((id) =>
      Object.keys(labels.get(id)?.names ?? {}),
    ),
  );
  const out: Record<string, string> = {};
  for (const locale of locales) {
    const name = (id: string) => labels.get(id)?.names[locale];
    const p = paints.map(name);
    const s = surfaces.map(name);
    if ([...p, ...s].some((n) => !n)) continue;
    out[locale] =
      locale === 'en' && p.length && s.length
        ? `${p.join(' and ')} on ${s.join(' and ')}`
        : [...p, ...s].join(', ');
  }
  return out;
}

/** Where it is kept: the current collection (no end date), not a private one; its number. */
function museumOf(
  e: WikidataEntity,
  labels: ReadonlyMap<string, ItemLabel>,
  term: (id: string) => TermRef | undefined,
): { ref: MuseumRef; inventoryNumber?: string } | undefined {
  const current = (e.claims?.P195 ?? []).filter(
    (c) => c.rank !== 'deprecated' && !c.qualifiers?.P582,
  );
  current.sort(
    (a, b) => Number(b.rank === 'preferred') - Number(a.rank === 'preferred'),
  );
  for (const c of current) {
    const id = (c.mainsnak.datavalue?.value as { id?: string } | undefined)?.id;
    if (!id || id === PRIVATE_COLLECTION) continue;
    const museum = term(id);
    if (!museum) continue;
    const countryId = labels.get(id)?.country;
    const country = countryId ? term(countryId) : undefined;
    const numbers = (e.claims?.P217 ?? []).filter(
      (n) => n.rank !== 'deprecated',
    );
    const own = numbers.find((n) =>
      (n.qualifiers?.P195 ?? []).some(
        (q) => (q.datavalue?.value as { id?: string } | undefined)?.id === id,
      ),
    );
    const number = (own ?? (numbers.length === 1 ? numbers[0] : undefined))
      ?.mainsnak.datavalue?.value;
    return {
      ref: { ...museum, ...(country ? { country } : {}) },
      ...(typeof number === 'string' && number
        ? { inventoryNumber: number }
        : {}),
    };
  }
  return undefined;
}
