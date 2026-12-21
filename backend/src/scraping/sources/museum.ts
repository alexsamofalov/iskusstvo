import type { Names } from '../../db/schema/index.js';
import type {
  KeywordRef,
  MuseumRef,
  PainterRef,
  YearsRef,
} from '../scraped.js';

const WIKIDATA_ITEM = /\/(Q[1-9][0-9]*)$/;

/** The Q-id at the end of a Wikidata URL, if it is one. */
export function qidOf(url: string | null | undefined): string | undefined {
  return url ? WIKIDATA_ITEM.exec(url.trim())?.[1] : undefined;
}

/** A museum source's own museum, in the shape the catalog looks it up by. */
export function museumRef(
  wikidataId: string,
  names: Names,
  country: { wikidataId: string; isoCode: string; names: Names },
): MuseumRef {
  return { wikidataId, names, country };
}

export const UNITED_STATES = {
  wikidataId: 'Q30',
  isoCode: 'US',
  names: { en: 'United States', ru: 'США' },
};
export const NETHERLANDS = {
  wikidataId: 'Q55',
  isoCode: 'NL',
  names: { en: 'Netherlands', ru: 'Нидерланды' },
};

/**
 * Is this record by our painter? By Wikidata id where the museum gives one, else by name
 * (and, when the museum gives them, life years close to the painter's).
 */
export function sameArtist(
  painter: PainterRef,
  found: {
    qids?: (string | undefined)[];
    name?: string | null;
    birthYear?: number | null;
  },
): boolean {
  const qids = (found.qids ?? []).filter((q): q is string => !!q);
  if (painter.wikidataId && qids.length)
    return qids.includes(painter.wikidataId);
  const name = normalizeName(found.name ?? '');
  const ours = Object.values(painter.names).map((n) => normalizeName(n ?? ''));
  if (!name || !ours.includes(name)) return false;
  if (found.birthYear && painter.birthYear)
    return Math.abs(found.birthYear - painter.birthYear) <= 2;
  return true;
}

const normalizeName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Years from a museum's begin and end years; "ca." in the display date means circa. */
export function yearsFrom(
  begin: number | null | undefined,
  end: number | null | undefined,
  display?: string | null,
): YearsRef | undefined {
  const from = begin ?? end;
  const to = end ?? begin;
  if (from == null || to == null || (from === 0 && to === 0) || from > to)
    return undefined;
  const circa = /\b(?:c\.|ca\.|circa|about)\s*/i.test(display ?? '');
  return { from, to, ...(circa ? { circa } : {}) };
}

/** Words a museum's Title Case tag keeps capitalized: names, not things. */
const PROPER = new Set(
  'christ jesus mary virgin madonna god saint st. john peter paul joseph venus mars apollo diana jupiter cupid bacchus hercules adam eve moses david bible paris rome venice london'.split(
    ' ',
  ),
);

/** A museum's subject tag ("Olive Trees") as a keyword, lower-cased like Wikidata's labels. */
export function tagKeyword(
  term: string,
  wikidataId: string | undefined,
  weight: number,
): KeywordRef {
  const en = term
    .trim()
    .split(/\s+/)
    .map((w) => (PROPER.has(w.toLowerCase()) ? w : w.toLowerCase()))
    .join(' ');
  return { ...(wikidataId ? { wikidataId } : {}), names: { en }, weight };
}

/** "16 x 12 1/2 in. (40.6 x 31.8 cm)" → height and width in centimetres. */
export function dimensionsFromText(
  text: string | null | undefined,
): { heightCm: number; widthCm: number } | undefined {
  const m =
    /\(?\s*(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)(?:\s*[x×]\s*\d+(?:\.\d+)?)?\s*cm/i.exec(
      text ?? '',
    );
  if (!m) return undefined;
  const heightCm = Number(m[1]);
  const widthCm = Number(m[2]);
  return heightCm > 0 && widthCm > 0 ? { heightCm, widthCm } : undefined;
}
