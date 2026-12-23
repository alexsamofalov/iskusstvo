import { Injectable } from '@nestjs/common';
import type { ImageRef } from '../scraped.js';
import { SourceHttp } from '../source-http.js';

const SPARQL = 'https://query.wikidata.org/sparql';
const API = 'https://www.wikidata.org/w/api.php';
const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
/** Widest Commons image we download: a standard thumbnail size, served from cache. */
export const COMMONS_MAX_WIDTH = 3840;
/** wbgetentities and the Commons API take at most 50 ids or titles per call. */
export const WIKIBASE_BATCH = 50;

/** One row of SPARQL results: variable → value (IRIs of items shortened to their Q-id). */
export type SparqlRow = Record<string, string>;

interface SparqlJson {
  results: { bindings: Record<string, { type: string; value: string }>[] };
}

/** A Wikidata claim's value, as wbgetentities returns it (only the parts we read). */
export interface Claim {
  rank: 'preferred' | 'normal' | 'deprecated';
  mainsnak: {
    datavalue?: {
      value:
        | string
        | { id: string }
        | { time: string; precision: number }
        | { amount: string; unit: string };
    };
  };
  qualifiers?: Record<string, Claim['mainsnak'][]>;
}

export interface WikidataEntity {
  id: string;
  labels?: Record<string, { value: string }>;
  descriptions?: Record<string, { value: string }>;
  claims?: Record<string, Claim[]>;
  sitelinks?: Record<string, { title: string; url?: string }>;
  missing?: string;
}

export interface CommonsFile {
  /** "File:…" title as asked. */
  title: string;
  url: string;
  pageUrl: string;
  /** Commons license code: pd, cc0, cc-by-sa-4.0… */
  license?: string;
  /** Plain text, HTML stripped. */
  credit?: string;
  artist?: string;
}

const ITEM_IRI = 'http://www.wikidata.org/entity/';

/** A referenced item's names by language, its ISO code when it is a country, and its country. */
export interface ItemLabel {
  names: Record<string, string>;
  iso?: string;
  /** P17: the country it is in (a museum's). */
  country?: string;
}

/**
 * Wikidata keeps a name shared by the Latin-script languages once, as "mul" (Albrecht Dürer
 * has no "en" label): it stands in for English when English has none.
 */
export function withMul(names: Record<string, string>): Record<string, string> {
  const { mul, ...rest } = names;
  return mul && !rest.en ? { ...rest, en: mul } : rest;
}

/** Wikidata SPARQL, the Wikibase API and the Commons API, over SourceHttp (paced, retried). */
@Injectable()
export class WikidataClient {
  /** Labels of countries, occupations, movements, materials…: shared by every painter and painting. */
  private readonly labelCache = new Map<string, ItemLabel>();

  constructor(private readonly http: SourceHttp) {}

  /**
   * Names of items in these languages ("mul" standing in for English), with ISO codes of
   * countries and the country items are in. Cached for the process.
   */
  async labels(
    ids: readonly string[],
    locales: readonly string[],
  ): Promise<Map<string, ItemLabel>> {
    // Only items: anything else (a blank node of "unknown value") would break the query.
    const missing = [...new Set(ids)].filter(
      (id) => ITEM_ID.test(id) && !this.labelCache.has(id),
    );
    const langs = [...locales, 'mul'].map((l) => `"${l}"`).join(', ');
    for (let i = 0; i < missing.length; i += 200) {
      const batch = missing.slice(i, i + 200);
      const rows = await this.sparql(`
        SELECT ?x ?label ?lang ?iso ?country WHERE {
          VALUES ?x { ${batch.map((q) => `wd:${q}`).join(' ')} }
          { ?x rdfs:label ?label FILTER(lang(?label) IN (${langs})) BIND(lang(?label) AS ?lang) }
          UNION { ?x wdt:P297 ?iso }
          UNION { ?x wdt:P17 ?country }
        }`);
      const found = new Map<string, ItemLabel>(
        batch.map((id) => [id, { names: {} }]),
      );
      for (const r of rows) {
        const label = found.get(r.x!)!;
        if (r.label && r.lang) label.names[r.lang] = r.label;
        if (r.iso) label.iso = r.iso;
        // An "unknown value" country is a blank node, not an item: no country then.
        if (
          r.country &&
          ITEM_ID.test(r.country) &&
          !label.country &&
          r.country !== r.x
        )
          label.country = r.country;
      }
      for (const [id, label] of found)
        this.labelCache.set(id, { ...label, names: withMul(label.names) });
    }
    return new Map(
      ids
        .filter((id) => this.labelCache.has(id))
        .map((id) => [id, this.labelCache.get(id)!]),
    );
  }

  async sparql(query: string): Promise<SparqlRow[]> {
    const res = await this.http.json<SparqlJson>(SPARQL, {
      form: { query },
      headers: { accept: 'application/sparql-results+json' },
      intervalMs: 1000,
    });
    return res.results.bindings.map((b) =>
      Object.fromEntries(
        Object.entries(b).map(([k, v]) => [
          k,
          v.type === 'uri' && v.value.startsWith(ITEM_IRI)
            ? v.value.slice(ITEM_IRI.length)
            : v.value,
        ]),
      ),
    );
  }

  /**
   * Items by a museum's own ids ("P4610" = an Art Institute of Chicago artwork id): which
   * Wikidata item each id belongs to. Ids no item has are left out.
   */
  async itemsByExternalId(
    property: string,
    ids: string[],
  ): Promise<Map<string, string>> {
    const found = new Map<string, string>();
    if (!/^P[1-9][0-9]*$/.test(property) || ids.length === 0) return found;
    const values = [...new Set(ids)].map((id) => JSON.stringify(id)).join(' ');
    const rows = await this.sparql(
      `SELECT ?id ?item WHERE { VALUES ?id { ${values} } ?item wdt:${property} ?id }`,
    );
    for (const r of rows)
      if (r.id && r.item && !found.has(r.id)) found.set(r.id, r.item);
    return found;
  }

  /**
   * Items by inventory number (P217) in a collection: for museums whose own id Wikidata seldom
   * records. Numbers no item has, or more than one item has, are left out.
   */
  async itemsByInventoryNumber(
    collection: string,
    numbers: string[],
  ): Promise<Map<string, string>> {
    const found = new Map<string, string>();
    if (!/^Q[1-9][0-9]*$/.test(collection) || numbers.length === 0)
      return found;
    const values = [...new Set(numbers)]
      .map((n) => JSON.stringify(n))
      .join(' ');
    const rows = await this.sparql(
      `SELECT ?inv ?item WHERE { VALUES ?inv { ${values} } ?item wdt:P217 ?inv ; wdt:P195 wd:${collection} }`,
    );
    const ambiguous = new Set<string>();
    for (const r of rows) {
      if (!r.inv || !r.item) continue;
      const known = found.get(r.inv);
      if (known && known !== r.item) ambiguous.add(r.inv);
      else found.set(r.inv, r.item);
    }
    for (const inv of ambiguous) found.delete(inv);
    return found;
  }

  /** Entities by id, in batches of 50; missing ones are left out. */
  async entities(
    ids: readonly string[],
    props: string,
    languages: readonly string[],
  ): Promise<Map<string, WikidataEntity>> {
    const found = new Map<string, WikidataEntity>();
    for (let i = 0; i < ids.length; i += WIKIBASE_BATCH) {
      const params = new URLSearchParams({
        action: 'wbgetentities',
        ids: ids.slice(i, i + WIKIBASE_BATCH).join('|'),
        props,
        languages: languages.join('|'),
        format: 'json',
      });
      const res = await this.http.json<{
        entities?: Record<string, WikidataEntity>;
      }>(`${API}?${params}`, { intervalMs: 500 });
      for (const entity of Object.values(res.entities ?? {}))
        if (entity.missing === undefined) found.set(entity.id, entity);
    }
    return found;
  }

  /** Commons files with their URL and license, in batches of 50; missing files are left out. */
  async commonsFiles(
    names: readonly string[],
  ): Promise<Map<string, CommonsFile>> {
    const found = new Map<string, CommonsFile>();
    const titles = [...new Set(names)].map((n) =>
      n.startsWith('File:') ? n : `File:${n}`,
    );
    for (let i = 0; i < titles.length; i += WIKIBASE_BATCH) {
      const params = new URLSearchParams({
        action: 'query',
        titles: titles.slice(i, i + WIKIBASE_BATCH).join('|'),
        prop: 'imageinfo',
        iiprop: 'url|size|extmetadata',
        iiurlwidth: String(COMMONS_MAX_WIDTH),
        iiextmetadatafilter: 'License|LicenseShortName|Credit|Artist',
        format: 'json',
      });
      const res = await this.http.json<{
        query?: {
          normalized?: { from: string; to: string }[];
          pages?: Record<
            string,
            {
              title: string;
              missing?: string;
              imageinfo?: {
                url: string;
                width?: number;
                thumburl?: string;
                thumbwidth?: number;
                descriptionurl: string;
                extmetadata?: Record<string, { value: string }>;
              }[];
            }
          >;
        };
      }>(`${COMMONS_API}?${params}`, { intervalMs: 500 });
      const asked = new Map(
        (res.query?.normalized ?? []).map((n) => [n.to, n.from]),
      );
      for (const page of Object.values(res.query?.pages ?? {})) {
        const info = page.imageinfo?.[0];
        if (page.missing !== undefined || !info) continue;
        const meta = info.extmetadata ?? {};
        const title = asked.get(page.title) ?? page.title;
        const file: CommonsFile = {
          title,
          // A scan can be 100 MB: a big one comes as a cached thumbnail of 3840 px, plenty
          // for an original we keep at 5 MB, and far lighter on Wikimedia. A pdf or djvu
          // (a scanned book) is no picture: its thumbnail is a jpeg of the first page; an svg's
          // is a png.
          url: (info.thumburl &&
          ((info.thumbwidth ?? 0) < (info.width ?? 0) ||
            DOCUMENT_FILE.test(page.title))
            ? info.thumburl
            : info.url
          ).split('?')[0]!,
          pageUrl: info.descriptionurl,
          license: meta.License?.value?.toLowerCase(),
          credit: plain(meta.Credit?.value),
          artist: plain(meta.Artist?.value),
        };
        found.set(title.replace(/^File:/, ''), file);
        found.set(title.replace(/^File:/, '').replace(/_/g, ' '), file);
      }
    }
    return found;
  }
}

/** Text of a Commons metadata value (it holds HTML), or undefined when empty. */
export function plain(html: string | undefined): string | undefined {
  const text = html
    ?.replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.slice(0, 500) : undefined;
}

/** Commons files that aren't raster pictures (scans, drawings); their thumbnails are. */
const DOCUMENT_FILE = /\.(pdf|djvu?|svg)$/i;

/** A Commons file as an image to import, when it is public domain or CC0. */
export function freeImage(file: CommonsFile | undefined): ImageRef | undefined {
  const license = freeLicense(file?.license);
  return file && license
    ? {
        url: file.url,
        license,
        credit: file.artist ?? file.credit,
        pageUrl: file.pageUrl,
      }
    : undefined;
}

/** pd and cc0 are the only licenses we import; Commons spells them a few ways. */
export function freeLicense(
  license: string | undefined,
): 'pd' | 'cc0' | undefined {
  if (!license) return undefined;
  if (license === 'cc0' || license === 'cc-zero' || license === 'cc0-1.0')
    return 'cc0';
  if (
    license === 'pd' ||
    license.startsWith('pd-') ||
    license === 'public domain'
  )
    return 'pd';
  return undefined;
}

/** Item ids a property points to (deprecated claims left out; preferred ones first). */
/** A Wikidata item id (Q42), as opposed to a blank node or a property. */
const ITEM_ID = /^Q\d+$/;

export function itemIds(entity: WikidataEntity, property: string): string[] {
  const claims = (entity.claims?.[property] ?? []).filter(
    (c) => c.rank !== 'deprecated',
  );
  claims.sort(
    (a, b) => Number(b.rank === 'preferred') - Number(a.rank === 'preferred'),
  );
  return [
    ...new Set(
      claims
        .map((c) => c.mainsnak.datavalue?.value)
        .filter(
          (v): v is { id: string } =>
            typeof v === 'object' && v !== null && 'id' in v,
        )
        .map((v) => v.id),
    ),
  ];
}

/** The first string value of a property (an external id, a file name). */
export function stringValue(
  entity: WikidataEntity,
  property: string,
): string | undefined {
  const claims = (entity.claims?.[property] ?? []).filter(
    (c) => c.rank !== 'deprecated',
  );
  claims.sort(
    (a, b) => Number(b.rank === 'preferred') - Number(a.rank === 'preferred'),
  );
  for (const c of claims) {
    const v = c.mainsnak.datavalue?.value;
    if (typeof v === 'string' && v) return v;
  }
  return undefined;
}

/** The year of a time property (signed; BCE negative), when precise to the year or better. */
export function yearValue(
  entity: WikidataEntity,
  property: string,
): number | undefined {
  const claims = (entity.claims?.[property] ?? []).filter(
    (c) => c.rank !== 'deprecated',
  );
  claims.sort(
    (a, b) => Number(b.rank === 'preferred') - Number(a.rank === 'preferred'),
  );
  for (const c of claims) {
    const v = c.mainsnak.datavalue?.value;
    if (
      typeof v === 'object' &&
      v !== null &&
      'time' in v &&
      v.precision >= 9
    ) {
      const m = /^([+-])(\d+)-/.exec(v.time);
      if (m) return (m[1] === '-' ? -1 : 1) * Number(m[2]);
    }
  }
  return undefined;
}

/** Labels (or descriptions) by language, empty ones left out. */
export function texts(
  values: Record<string, { value: string }> | undefined,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values ?? {})
      .filter(([, v]) => v.value?.trim())
      .map(([lang, v]) => [lang, v.value.trim()]),
  );
}
