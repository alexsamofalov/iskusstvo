import { Injectable } from '@nestjs/common';
import type { PaintingSource } from '../painting-source.js';
import type {
  KeywordRef,
  PainterRef,
  ScrapedPainting,
  SourcePage,
  TermRef,
} from '../scraped.js';
import { SourceHttp } from '../source-http.js';
import {
  dimensionsFromText,
  museumRef,
  sameArtist,
  UNITED_STATES,
  yearsFrom,
} from './museum.js';

const API = 'https://api.artic.edu/api/v1';
/**
 * AIC allows 60 requests a minute; at exactly that, its Cloudflare blocked us (403). 40 a
 * minute leaves room for the image downloads from www.artic.edu behind the same firewall.
 */
const INTERVAL_MS = 1500;

const PAGE = 20;
/** Paintings only: the catalog holds no prints, drawings or photographs. */
const KINDS = /^Painting$/;
/** Subjects that are the painting's exhibition history, not what it shows. */
const NOT_SUBJECTS = /fair|exposition|century of progress|^painting$/i;
const FIELDS = [
  'id',
  'title',
  'date_start',
  'date_end',
  'date_display',
  'medium_display',
  'dimensions',
  'artist_id',
  'is_public_domain',
  'image_id',
  'main_reference_number',
  'artwork_type_title',
  'subject_titles',
  'style_titles',
  'credit_line',
].join(',');

export const ARTIC = museumRef(
  'Q239303',
  { en: 'Art Institute of Chicago', ru: 'Чикагский институт искусств' },
  UNITED_STATES,
);

interface Agent {
  id: number;
  title: string;
  birth_date: number | null;
  ulan_id: number | null;
}

export interface ArticArtwork {
  id: number;
  title?: string | null;
  date_start?: number | null;
  date_end?: number | null;
  date_display?: string | null;
  medium_display?: string | null;
  dimensions?: string | null;
  is_public_domain?: boolean;
  image_id?: string | null;
  main_reference_number?: string | null;
  artwork_type_title?: string | null;
  subject_titles?: string[] | null;
  style_titles?: string[] | null;
  credit_line?: string | null;
}

/**
 * The Art Institute of Chicago's API: its artist (an "agent", matched by the painter's Getty
 * ULAN id, else by name and birth year), then that artist's paintings and prints, 20 a page.
 * Public-domain works are CC0, their images served to fit 3000 px.
 */
@Injectable()
export class ArticSource implements PaintingSource {
  readonly id = 'artic';
  readonly authoritative = true;

  constructor(private readonly http: SourceHttp) {}

  /** AIC's pace, and our name in AIC-User-Agent too, as AIC asks of API clients. */
  private options() {
    return {
      intervalMs: INTERVAL_MS,
      headers: { 'AIC-User-Agent': this.http.userAgent },
    };
  }

  async paintingsBy(painter: PainterRef, cursor?: string): Promise<SourcePage> {
    const [agentId, pageText] = (cursor ?? '').split(':');
    const agent = agentId ? Number(agentId) : await this.findAgent(painter);
    if (!agent) return { items: [] };
    const page = Number(pageText ?? 1) || 1;
    const params = new URLSearchParams({
      'query[bool][must][][term][artist_id]': String(agent),
      fields: FIELDS,
      limit: String(PAGE),
      page: String(page),
    });
    const res = await this.http.json<{
      pagination: { total_pages: number };
      data: ArticArtwork[];
    }>(`${API}/artworks/search?${params}`, this.options());
    return {
      items: res.data
        .filter((a) => KINDS.test(a.artwork_type_title ?? ''))
        .map(toPainting),
      ...(page < res.pagination.total_pages
        ? { next: `${agent}:${page + 1}` }
        : {}),
    };
  }

  private async findAgent(painter: PainterRef): Promise<number | undefined> {
    const name = painter.names.en;
    if (!name) return undefined;
    const params = new URLSearchParams({
      q: name,
      fields: 'id,title,birth_date,ulan_id',
      limit: '10',
    });
    const res = await this.http.json<{ data: Agent[] }>(
      `${API}/agents/search?${params}`,
      this.options(),
    );
    const ulan = painter.sourceIds.ulan;
    const byUlan = ulan
      ? res.data.find((a) => String(a.ulan_id) === ulan)
      : undefined;
    if (byUlan) return byUlan.id;
    return res.data.find((a) =>
      sameArtist(
        { ...painter, wikidataId: null },
        { name: a.title, birthYear: a.birth_date },
      ),
    )?.id;
  }
}

export function toPainting(a: ArticArtwork): ScrapedPainting {
  const url = `https://www.artic.edu/artworks/${a.id}`;
  const years = yearsFrom(a.date_start, a.date_end, a.date_display);
  const size = dimensionsFromText(a.dimensions?.split(';')[0]);
  const subjects = [
    ...new Set(
      (a.subject_titles ?? [])
        .map((s) => s.replace(/\s*\([^)]*\)\s*$/, '').trim())
        .filter((s) => s && !NOT_SUBJECTS.test(s)),
    ),
  ];
  return {
    record: { source: 'artic', externalId: String(a.id), url },
    titles: { en: a.title?.trim() || `Art Institute of Chicago ${a.id}` },
    ...(a.medium_display ? { media: { en: a.medium_display } } : {}),
    ...(years ? { years } : {}),
    ...size,
    museum: ARTIC,
    ...(a.main_reference_number
      ? { inventoryNumber: a.main_reference_number }
      : {}),
    styles: (a.style_titles ?? [])
      .filter((s) => !/century/i.test(s))
      .map((en): TermRef => ({ names: { en } })),
    keywords: subjects.map((en): KeywordRef => ({ names: { en }, weight: 4 })),
    ...(a.is_public_domain && a.image_id
      ? {
          image: {
            url: `https://www.artic.edu/iiif/2/${a.image_id}/full/!3000,3000/0/default.jpg`,
            license: 'cc0' as const,
            credit: ['Art Institute of Chicago', a.credit_line]
              .filter(Boolean)
              .join(', '),
            pageUrl: url,
          },
        }
      : {}),
  };
}
