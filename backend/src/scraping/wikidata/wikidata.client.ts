import { Injectable } from '@nestjs/common';
import { SourceHttp } from '../source-http.js';

const SPARQL = 'https://query.wikidata.org/sparql';
const API = 'https://www.wikidata.org/w/api.php';
const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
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

/** Wikidata SPARQL, the Wikibase API and the Commons API, over SourceHttp (paced, retried). */
@Injectable()
export class WikidataClient {
  constructor(private readonly http: SourceHttp) {}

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
        iiprop: 'url|extmetadata',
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
          url: info.url.split('?')[0]!,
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
function plain(html: string | undefined): string | undefined {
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
