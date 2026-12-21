import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import type { Env } from '../../config/env.js';
import { redisConnectionFromUrl } from '../../config/redis.js';
import { csvRecords } from '../csv.js';
import type { SourceHttp } from '../source-http.js';

/** The National Gallery of Art's open data, published as CSV files on GitHub. */
export const NGA_DATA =
  'https://raw.githubusercontent.com/NationalGalleryOfArt/opendata/main/data';
/** How long a built index is used before the CSVs are read again. */
export const NGA_INDEX_TTL_DAYS = 30;

export interface NgaObject {
  id: number;
  accession: string;
  title: string;
  date: string;
  begin: number | null;
  end: number | null;
  medium: string;
  dimensions: string;
  credit: string;
  wikidataId?: string;
  /** IIIF base URL of the open-access primary image. */
  image?: string;
  themes: string[];
  keywords: string[];
  styles: string[];
}

/** The gallery's paintings by artist: the part of some 230 MB of CSV that a scraper needs. */
export interface NgaIndex {
  builtAt: string;
  /** Painting ids by the artist's Wikidata id, with an image first. */
  byArtist: Record<string, number[]>;
  objects: Record<string, NgaObject>;
}

/** Where the built index is kept, so every worker reads the CSVs once a month, not per job. */
export abstract class NgaIndexStore {
  abstract load(): Promise<NgaIndex | undefined>;
  abstract save(index: NgaIndex): Promise<void>;
}

const KEY = 'scraping:nga-index:v1';

/** The index in Redis, gzipped (a few MB), shared by every worker. */
@Injectable()
export class RedisNgaIndexStore
  extends NgaIndexStore
  implements OnApplicationShutdown
{
  private readonly redis: Redis;

  constructor(config: ConfigService<Env, true>) {
    super();
    this.redis = new Redis({
      ...redisConnectionFromUrl(config.get('REDIS_URL', { infer: true })),
      lazyConnect: true,
      maxRetriesPerRequest: 3,
    });
  }

  async load(): Promise<NgaIndex | undefined> {
    const data = await this.redis.getBuffer(KEY);
    if (!data) return undefined;
    return JSON.parse(
      (await promisify(gunzip)(data)).toString('utf8'),
    ) as NgaIndex;
  }

  async save(index: NgaIndex): Promise<void> {
    const data = await promisify(gzip)(JSON.stringify(index));
    await this.redis.set(KEY, data, 'EX', NGA_INDEX_TTL_DAYS * 24 * 60 * 60);
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.redis.status !== 'wait') await this.redis.quit();
  }
}

const QID = /^Q[1-9][0-9]*$/;
const TERM_FIELDS: Record<string, 'themes' | 'keywords' | 'styles'> = {
  Theme: 'themes',
  Keyword: 'keywords',
  Style: 'styles',
};
/** Header-like placeholder terms, names ("van Rijn, Rembrandt") and guesses ("Arles ?"). */
const NOT_A_TERM = /^(?:Themes|Keywords|Styles)$|,|\?$/;
/** The painter's own work: not "Imitator of", "Follower of", "Workshop of" or "after". */
const OWN_ROLES = new Set(['artist', 'painter']);
const OWN_PREFIXES = new Set(['', 'and', 'Attributed to']);

/**
 * Reads the CSVs one after another, as they download, keeping only paintings by artists with
 * a Wikidata id.
 */
export async function buildNgaIndex(
  http: SourceHttp,
  now = new Date(),
): Promise<NgaIndex> {
  const rows = (file: string) =>
    csvRecords(http.chunks(`${NGA_DATA}/${file}.csv`));
  const artists = new Map<string, string>();
  for await (const c of rows('constituents'))
    if (QID.test(c.wikidataid ?? ''))
      artists.set(c.constituentid!, c.wikidataid!);

  const objects: Record<string, NgaObject> = {};
  for await (const o of rows('objects')) {
    if (o.classification !== 'Painting' || o.isvirtual === '1') continue;
    const year = (v: string | undefined) =>
      v && /^-?\d+$/.test(v) ? Number(v) : null;
    objects[o.objectid!] = {
      id: Number(o.objectid),
      accession: o.accessionnum ?? '',
      title: o.title ?? '',
      date: o.displaydate ?? '',
      begin: year(o.beginyear),
      end: year(o.endyear),
      medium: o.medium ?? '',
      dimensions: o.dimensions ?? '',
      credit: o.creditline ?? '',
      ...(QID.test(o.wikidataid ?? '') ? { wikidataId: o.wikidataid } : {}),
      themes: [],
      keywords: [],
      styles: [],
    };
  }

  const byArtist: Record<string, number[]> = {};
  for await (const link of rows('objects_constituents')) {
    const qid = artists.get(link.constituentid!);
    const own =
      OWN_ROLES.has(link.role ?? '') && OWN_PREFIXES.has(link.prefix ?? '');
    if (link.roletype !== 'artist' || !own || !qid || !objects[link.objectid!])
      continue;
    const ids = (byArtist[qid] ??= []);
    if (!ids.includes(Number(link.objectid))) ids.push(Number(link.objectid));
  }

  for await (const image of rows('published_images')) {
    const object = objects[image.depictstmsobjectid!];
    if (
      object &&
      image.viewtype === 'primary' &&
      image.openaccess === '1' &&
      !object.image
    )
      object.image = image.iiifurl;
  }

  for await (const term of rows('objects_terms')) {
    const object = objects[term.objectid!];
    const field = TERM_FIELDS[term.termtype ?? ''];
    const value = term.term?.trim();
    if (
      object &&
      field &&
      value &&
      !NOT_A_TERM.test(value) &&
      !object[field].includes(value)
    )
      object[field].push(value);
  }

  // Only what some artist links to; with an image first.
  const kept: Record<string, NgaObject> = {};
  for (const ids of Object.values(byArtist)) {
    ids.sort(
      (a, b) =>
        Number(!objects[a]!.image) - Number(!objects[b]!.image) || a - b,
    );
    for (const id of ids) kept[id] = objects[id]!;
  }
  return { builtAt: now.toISOString(), byArtist, objects: kept };
}
