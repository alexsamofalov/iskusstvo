import { Injectable } from '@nestjs/common';
import type { PainterRef } from '../../scraped.js';
import { SourceHttp } from '../../source-http.js';
import { freeLicense, plain } from '../../wikidata/wikidata.client.js';
import type {
  RecordingPage,
  RecordingSource,
  ScrapedRecording,
} from '../recording-source.js';
import { cleanTitle } from './titles.js';

const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
/** Files per page: one category request and one file-info request. */
export const COMMONS_PAGE = 25;
/** Shorter files are sound samples, chords and excerpts, not pieces. */
export const MIN_SECONDS = 30;
const INTERVAL_MS = 500;

interface CategoryInfoResponse {
  query?: {
    normalized?: { from: string; to: string }[];
    pages?: Record<string, { title: string; categoryinfo?: { files: number } }>;
  };
}

interface MembersResponse {
  continue?: { cmcontinue?: string };
  query?: { categorymembers?: { title: string }[] };
}

interface VideoInfo {
  url: string;
  descriptionurl: string;
  mime: string;
  duration?: number;
  derivatives?: { src: string; type?: string; transcodekey?: string }[];
  extmetadata?: Record<string, { value: string }>;
}

interface FilesResponse {
  query?: {
    pages?: Record<string, { title: string; videoinfo?: VideoInfo[] }>;
  };
}

/**
 * Wikimedia Commons: a composer's "Audio files of music by …" category, found by their
 * English name or else by their Commons category on Wikidata (P373). Commons holds Ogg
 * files mostly and serves an mp3 of each: the original when it is an mp3, else that
 * transcode. Only public domain and CC0 files of at least MIN_SECONDS are kept; MIDI and
 * video are left out. The cursor is the category and Commons' continue token.
 */
@Injectable()
export class CommonsSource implements RecordingSource {
  readonly id = 'commons';

  constructor(private readonly http: SourceHttp) {}

  async recordingsBy(
    composer: PainterRef,
    cursor?: string,
  ): Promise<RecordingPage> {
    const split = cursor?.indexOf('|') ?? -1;
    const category =
      cursor && split > 0
        ? cursor.slice(0, split)
        : await this.findCategory(composer);
    if (!category) return { items: [] };
    const members = await this.http.json<MembersResponse>(
      `${COMMONS_API}?${new URLSearchParams({
        action: 'query',
        list: 'categorymembers',
        cmtitle: category,
        cmtype: 'file',
        cmlimit: String(COMMONS_PAGE),
        ...(cursor && split > 0 ? { cmcontinue: cursor.slice(split + 1) } : {}),
        format: 'json',
      })}`,
      { intervalMs: INTERVAL_MS },
    );
    const titles = (members.query?.categorymembers ?? []).map((m) => m.title);
    const items = titles.length ? await this.files(titles, composer) : [];
    const cont = members.continue?.cmcontinue;
    return { items, ...(cont ? { next: `${category}|${cont}` } : {}) };
  }

  /** The first audio category with files: by English name, else by Wikidata's P373. */
  private async findCategory(
    composer: PainterRef,
  ): Promise<string | undefined> {
    const byName = composer.names.en;
    if (byName) {
      const found = await this.withFiles(byName);
      if (found) return found;
    }
    if (!composer.wikidataId) return undefined;
    const res = await this.http.json<{
      entities?: Record<
        string,
        {
          claims?: Record<
            string,
            { mainsnak?: { datavalue?: { value?: unknown } } }[]
          >;
        }
      >;
    }>(
      `${WIKIDATA_API}?${new URLSearchParams({
        action: 'wbgetentities',
        ids: composer.wikidataId,
        props: 'claims',
        format: 'json',
      })}`,
      { intervalMs: INTERVAL_MS },
    );
    const p373 =
      res.entities?.[composer.wikidataId]?.claims?.P373?.[0]?.mainsnak
        ?.datavalue?.value;
    return typeof p373 === 'string' && p373 !== byName
      ? this.withFiles(p373)
      : undefined;
  }

  private async withFiles(name: string): Promise<string | undefined> {
    const title = `Category:Audio files of music by ${name}`;
    const res = await this.http.json<CategoryInfoResponse>(
      `${COMMONS_API}?${new URLSearchParams({
        action: 'query',
        titles: title,
        prop: 'categoryinfo',
        format: 'json',
      })}`,
      { intervalMs: INTERVAL_MS },
    );
    const page = Object.values(res.query?.pages ?? {})[0];
    return (page?.categoryinfo?.files ?? 0) > 0 ? page!.title : undefined;
  }

  private async files(
    titles: string[],
    composer: PainterRef,
  ): Promise<ScrapedRecording[]> {
    const res = await this.http.json<FilesResponse>(
      `${COMMONS_API}?${new URLSearchParams({
        action: 'query',
        titles: titles.join('|'),
        prop: 'videoinfo',
        viprop: 'url|size|mime|derivatives|extmetadata',
        viextmetadatafilter: 'License|ObjectName|Artist',
        format: 'json',
      })}`,
      { intervalMs: INTERVAL_MS },
    );
    const byTitle = new Map(
      Object.values(res.query?.pages ?? {}).map((p) => [p.title, p]),
    );
    // In category order: Commons returns the pages keyed by id.
    return titles.flatMap((title) => {
      const page = byTitle.get(title);
      const recording =
        page && toRecording(page.title, page.videoinfo?.[0], composer);
      return recording ? [recording] : [];
    });
  }
}

/** A Commons audio file as a recording, or undefined when it can't be one. */
export function toRecording(
  title: string,
  info: VideoInfo | undefined,
  composer: PainterRef,
): ScrapedRecording | undefined {
  if (!info) return undefined;
  const isAudio =
    info.mime.startsWith('audio/') || info.mime === 'application/ogg';
  if (!isAudio || /midi/.test(info.mime)) return undefined;
  if ((info.duration ?? 0) < MIN_SECONDS) return undefined;
  const meta = info.extmetadata ?? {};
  const license = freeLicense(meta.License?.value?.toLowerCase());
  if (!license) return undefined;
  const mp3 =
    info.mime === 'audio/mpeg'
      ? info.url
      : info.derivatives?.find((d) => d.transcodekey === 'mp3')?.src;
  if (!mp3) return undefined;

  const name = title.replace(/^File:/, '');
  const fromFile = name.replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ');
  const credit = plain(meta.Artist?.value);
  return {
    record: { source: 'commons', externalId: name, url: info.descriptionurl },
    titles: {
      en: cleanTitle(plain(meta.ObjectName?.value) ?? fromFile, composer),
    },
    audio: {
      url: mp3,
      license,
      ...(credit ? { credit } : {}),
      pageUrl: info.descriptionurl,
    },
  };
}
