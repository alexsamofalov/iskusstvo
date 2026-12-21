import { Injectable } from '@nestjs/common';
import type { PaintingSource } from '../painting-source.js';
import type { PainterRef, ScrapedPainting, SourcePage } from '../scraped.js';
import { SourceHttp } from '../source-http.js';
import {
  dimensionsFromText,
  museumRef,
  sameArtist,
  UNITED_STATES,
  yearsFrom,
} from './museum.js';

const API = 'https://openaccess-api.clevelandart.org/api/artworks/';
const INTERVAL_MS = 500;
const PAGE = 20;
/** Paintings only: the catalog holds no prints, drawings or photographs. */
const KINDS = /^Painting$/;

export const CLEVELAND = museumRef(
  'Q657415',
  { en: 'Cleveland Museum of Art', ru: 'Кливлендский музей искусств' },
  UNITED_STATES,
);

interface Size {
  height?: number | null;
  width?: number | null;
}

export interface ClevelandArtwork {
  id: number;
  accession_number: string;
  title?: string | null;
  creation_date?: string | null;
  creation_date_earliest?: number | null;
  creation_date_latest?: number | null;
  type?: string | null;
  technique?: string | null;
  measurements?: string | null;
  dimensions?: { unframed?: Size; overall?: Size } | null;
  share_license_status?: string | null;
  creators?: { description?: string | null; role?: string | null }[] | null;
  images?: {
    print?: { url?: string } | null;
    web?: { url?: string } | null;
  } | null;
  description?: string | null;
  url?: string | null;
  creditline?: string | null;
}

/**
 * The Cleveland Museum of Art's open access API: a painter's works by name (the museum's
 * creator line, "Vincent van Gogh (Dutch, 1853–1890)", checked against name and birth year),
 * paintings and prints, 20 a page, with the curators' description. CC0 works come with a
 * 3400 px image.
 */
@Injectable()
export class ClevelandSource implements PaintingSource {
  readonly id = 'cleveland';
  readonly authoritative = true;

  constructor(private readonly http: SourceHttp) {}

  async paintingsBy(painter: PainterRef, cursor?: string): Promise<SourcePage> {
    const name = painter.names.en;
    if (!name) return { items: [] };
    const skip = Number(cursor ?? 0);
    const params = new URLSearchParams({
      artists: name,
      has_image: '1',
      limit: String(PAGE),
      skip: String(skip),
    });
    const res = await this.http.json<{
      info: { total: number };
      data: ClevelandArtwork[];
    }>(`${API}?${params}`, { intervalMs: INTERVAL_MS });
    const items = res.data
      .filter((a) => KINDS.test(a.type ?? '') && byPainter(painter, a))
      .map(toPainting);
    return {
      items,
      ...(skip + PAGE < res.info.total ? { next: String(skip + PAGE) } : {}),
    };
  }
}

/** Is the work's artist our painter: "Name (Nationality, born–died)". */
function byPainter(painter: PainterRef, a: ClevelandArtwork): boolean {
  return (a.creators ?? []).some((c) => {
    if (c.role && c.role !== 'artist') return false;
    const m = /^(.*?)\s*\((?:[^,)]*,\s*)?(?:c\.\s*)?(\d{3,4})?/.exec(
      c.description ?? '',
    );
    return sameArtist(
      { ...painter, wikidataId: null },
      {
        name: m?.[1] ?? c.description,
        birthYear: m?.[2] ? Number(m[2]) : null,
      },
    );
  });
}

export function toPainting(a: ClevelandArtwork): ScrapedPainting {
  const url = a.url ?? `https://clevelandart.org/art/${a.accession_number}`;
  const years = yearsFrom(
    a.creation_date_earliest,
    a.creation_date_latest,
    a.creation_date,
  );
  const metres = a.dimensions?.unframed ?? a.dimensions?.overall;
  const size =
    metres?.height && metres.width
      ? { heightCm: cm(metres.height), widthCm: cm(metres.width) }
      : dimensionsFromText(
          /Unframed:([^;]*)/i.exec(a.measurements ?? '')?.[1] ?? a.measurements,
        );
  const description = plain(a.description);
  const image = a.images?.print?.url ?? a.images?.web?.url;
  return {
    record: { source: 'cleveland', externalId: a.accession_number, url },
    titles: {
      en: a.title?.trim() || `Cleveland Museum of Art ${a.accession_number}`,
    },
    ...(description ? { descriptions: { en: description } } : {}),
    ...(a.technique ? { media: { en: capitalize(a.technique) } } : {}),
    ...(years ? { years } : {}),
    ...size,
    museum: CLEVELAND,
    inventoryNumber: a.accession_number,
    ...(a.share_license_status === 'CC0' && image
      ? {
          image: {
            url: image,
            license: 'cc0' as const,
            credit: ['The Cleveland Museum of Art', a.creditline]
              .filter(Boolean)
              .join(', '),
            pageUrl: url,
          },
        }
      : {}),
  };
}

const cm = (m: number) => Math.round(m * 1000) / 10;
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The curators' text without its HTML. */
function plain(html: string | null | undefined): string | undefined {
  const text = html
    ?.replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return text || undefined;
}
