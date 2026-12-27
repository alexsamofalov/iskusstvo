import { Injectable } from '@nestjs/common';
import type { ImageLicense } from '../../../db/schema/index.js';
import { SourceHttp } from '../../source-http.js';
import type {
  ComposerRef,
  RecordingPage,
  RecordingSource,
  ScrapedAlbum,
  ScrapedRecording,
} from '../recording-source.js';
import { namesTheComposer } from './composer-match.js';
import { cleanTitle, fold, surnames } from './titles.js';

const ARCHIVE = 'https://archive.org';
/** Items per page: each is one search hit and one metadata request. */
export const ARCHIVE_PAGE = 3;
/** Shorter files are announcements and excerpts. */
export const MIN_SECONDS = 60;
/** Longer files are mixes of many pieces ("The Best of…"), not one recording. */
export const MAX_SECONDS = 60 * 60;
/** Spoken word and shows: audiobooks of composers' lives, podcasts, radio. */
const NOT_MUSIC_COLLECTIONS = [
  'librivoxaudio',
  'podcasts',
  'radioprograms',
  'oldtimeradio',
  'audio_bookspoetry',
];

interface SearchResponse {
  response?: {
    numFound?: number;
    docs?: {
      identifier: string;
      title?: string | string[];
      creator?: string | string[];
      subject?: string | string[];
      collection?: string | string[];
      licenseurl?: string;
    }[];
  };
}

interface ItemFile {
  name: string;
  format?: string;
  title?: string;
  track?: string;
  length?: string;
}

interface MetadataResponse {
  metadata?: {
    identifier?: string;
    title?: string | string[];
    creator?: string | string[];
    subject?: string | string[];
    collection?: string | string[];
    date?: string;
    year?: string;
    licenseurl?: string;
  };
  files?: ItemFile[];
}

/**
 * The Internet Archive: audio items under a public domain mark, a public domain dedication or
 * CC0 whose title names the composer (Musopen's recordings, 78 rpm discs of the Library of
 * Congress' National Jukebox, the Great 78 Project). Audiobooks, podcasts and radio are left
 * out, and so are items that don't name this composer's music (namesTheComposer: not a
 * namesake's, not a sermon by a Pastor Weber). Each item is an album: its
 * mp3s from MIN_SECONDS to MAX_SECONDS are its tracks, in order, and its scanned sleeve is
 * its cover. Most downloaded first; the cursor
 * is the search page.
 */
@Injectable()
export class ArchiveSource implements RecordingSource {
  readonly id = 'archive';

  constructor(private readonly http: SourceHttp) {}

  async recordingsBy(
    composer: ComposerRef,
    cursor?: string,
  ): Promise<RecordingPage> {
    const surname = surnames(composer)[0];
    if (!surname) return { items: [] };
    const page = Number(cursor ?? 1);
    const params = new URLSearchParams({
      q: [
        'mediatype:audio',
        '(licenseurl:*publicdomain* OR licenseurl:*zero*)',
        `title:(${JSON.stringify(surname)})`,
        `-collection:(${NOT_MUSIC_COLLECTIONS.join(' OR ')})`,
      ].join(' AND '),
      rows: String(ARCHIVE_PAGE),
      page: String(page),
      output: 'json',
    });
    for (const f of [
      'identifier',
      'title',
      'creator',
      'subject',
      'collection',
      'licenseurl',
    ])
      params.append('fl[]', f);
    params.append('sort[]', 'downloads desc');
    const res = await this.http.json<SearchResponse>(
      `${ARCHIVE}/advancedsearch.php?${params}`,
    );
    const docs = res.response?.docs ?? [];
    const items: ScrapedRecording[] = [];
    for (const doc of docs) {
      const title = first(doc.title) ?? '';
      if (!fold(title).includes(fold(surname))) continue;
      if (
        !licenseOf(doc.licenseurl) ||
        !namesTheComposer(itemText(doc), composer)
      )
        continue;
      const meta = await this.http.json<MetadataResponse>(
        `${ARCHIVE}/metadata/${encodeURIComponent(doc.identifier)}`,
      );
      items.push(...toRecordings(doc.identifier, meta, composer));
    }
    const more = page * ARCHIVE_PAGE < (res.response?.numFound ?? 0);
    return { items, ...(more ? { next: String(page + 1) } : {}) };
  }

  /** What an item says about itself (itemText); undefined when the Archive has no such item. */
  async itemText(identifier: string): Promise<string | undefined> {
    const meta = await this.http.json<MetadataResponse>(
      `${ARCHIVE}/metadata/${encodeURIComponent(identifier)}`,
    );
    return meta.metadata ? itemText(meta.metadata) : undefined;
  }
}

/** The recordings of one item: its mp3 files as the tracks of an album. */
export function toRecordings(
  identifier: string,
  meta: MetadataResponse,
  composer: ComposerRef,
): ScrapedRecording[] {
  const license = licenseOf(meta.metadata?.licenseurl);
  if (!license || !namesTheComposer(itemText(meta.metadata ?? {}), composer))
    return [];
  const page = `${ARCHIVE}/details/${encodeURIComponent(identifier)}`;
  const files = meta.files ?? [];
  const mp3s = files
    .filter((f) => /mp3$/i.test(f.format ?? '') && /\.mp3$/i.test(f.name))
    .filter((f) => {
      const length = seconds(f.length);
      return length >= MIN_SECONDS && length <= MAX_SECONDS;
    })
    // Within one rate the same take comes once: VBR rather than 64Kbps.
    .filter(
      (f, _i, all) =>
        f.format === 'VBR MP3' || !all.some((o) => o.format === 'VBR MP3'),
    )
    .toSorted(
      (a, b) =>
        trackNo(a) - trackNo(b) ||
        a.name.localeCompare(b.name, 'en', { numeric: true }),
    );
  if (!mp3s.length) return [];

  const creators = (
    Array.isArray(meta.metadata?.creator)
      ? meta.metadata.creator
      : [meta.metadata?.creator]
  ).filter((c): c is string => !!c);
  const performers = creators.filter(
    (c) => !surnames(composer).some((s) => fold(c).includes(fold(s))),
  );
  const year = Number(
    /\b(1[89]\d\d|20\d\d)\b/.exec(
      meta.metadata?.year ?? meta.metadata?.date ?? '',
    )?.[1],
  );
  // The sleeve: a scan (JPEG) or the item's image, never the spectrograms (PNG) or the tile.
  const image =
    files.find((f) => f.format === 'Item Image') ??
    files.find((f) => f.format === 'JPEG');
  const album: ScrapedAlbum = {
    record: { source: 'archive', externalId: identifier, url: page },
    // The composer's name stays: on an album it says whose music it holds.
    titles: { en: (first(meta.metadata?.title) ?? identifier).trim() },
    ...(year ? { years: { from: year, to: year } } : {}),
    ...(image
      ? {
          cover: {
            url: downloadUrl(identifier, image.name),
            license,
            pageUrl: page,
          },
        }
      : {}),
  };
  return mp3s.map((file, i) => ({
    record: {
      source: 'archive',
      externalId: `${identifier}/${file.name}`,
      url: page,
    },
    titles: {
      en: cleanTitle(
        file.title?.trim() ||
          // "01 Le Lac Des Cygnes.mp3": the track number is the album position.
          file.name
            .replace(/\.mp3$/i, '')
            .replace(/_/g, ' ')
            .replace(/^\d{1,3}(?:[\s.)-]+|$)/, ''),
        composer,
      ),
    },
    audio: {
      url: downloadUrl(identifier, file.name),
      license,
      ...(performers.length
        ? { credit: performers.join(', ').slice(0, 500) }
        : {}),
      pageUrl: page,
    },
    album,
    albumPosition: i + 1,
  }));
}

/**
 * What an item says about itself, to tell whose music it holds: title, creators, subject tags
 * and collections ("78rpm", "georgeblood" for 78 rpm discs).
 */
export function itemText(item: {
  title?: string | string[];
  creator?: string | string[];
  subject?: string | string[];
  collection?: string | string[];
}): string {
  return [item.title, item.creator, item.subject, item.collection]
    .flatMap((v) => (Array.isArray(v) ? v : [v]))
    .filter(Boolean)
    .join(' | ');
}

/** pd for a public domain mark or dedication, cc0 for CC0; else not free. */
export function licenseOf(url: string | undefined): ImageLicense | undefined {
  if (!url) return undefined;
  if (/creativecommons\.org\/publicdomain\/zero\//.test(url)) return 'cc0';
  if (
    /creativecommons\.org\/(publicdomain\/mark\/|licenses\/publicdomain\/?$)/.test(
      url,
    )
  )
    return 'pd';
  return undefined;
}

const first = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;

/** "12:40", "1:02:03" or "760.5" as seconds. */
function seconds(length: string | undefined): number {
  if (!length) return 0;
  return length.includes(':')
    ? length.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
    : Number(length);
}

const trackNo = (f: ItemFile) => Number.parseInt(f.track ?? '', 10) || 9999;

const downloadUrl = (identifier: string, name: string) =>
  `${ARCHIVE}/download/${encodeURIComponent(identifier)}/${name
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
