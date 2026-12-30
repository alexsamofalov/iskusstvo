import { sql, type SQL } from 'drizzle-orm';
import type { Database } from '../../db/db.module.js';
import type { Term } from '../shared/catalog.types.js';
import { badInput } from '../shared/graphql/catalog.args.js';
import { SHOWN, type SalonKind } from './shown.js';

/** How long a novel takes to read: up to some minutes, or longer than the longest of those. */
export enum ReadingLength {
  TEN_MINUTES = 'TEN_MINUTES',
  HALF_AN_HOUR = 'HALF_AN_HOUR',
  AN_HOUR = 'AN_HOUR',
  THREE_HOURS = 'THREE_HOURS',
  LONGER = 'LONGER',
}

/** The minutes each length goes up to; LONGER is anything past the last. */
export const LENGTH_MINUTES: Record<
  Exclude<ReadingLength, 'LONGER'>,
  number
> = {
  TEN_MINUTES: 10,
  HALF_AN_HOUR: 30,
  AN_HOUR: 60,
  THREE_HOURS: 180,
};

/** Where a work comes from and when: its lead artist's country (a slug), and its century. */
export interface WorkFilter {
  country?: string;
  /** 19 for the 19th century (1801–1900); -5 for the 5th century BCE. */
  century?: number;
  /** How long a novel takes to read; other kinds ignore it. */
  length?: ReadingLength;
}

export interface Facets {
  /** The lead artists' countries, most works first (the chosen one always among them). */
  countries: (Term & { works: number })[];
  /** Centuries in order, earliest first. */
  centuries: { century: number; works: number }[];
}

const SLUG = /^[a-z0-9-]{1,80}$/;
/** The earliest century there is art from, and this one. */
const CENTURIES = { min: -40, max: 21 };

/** A filter from the API's arguments; a malformed one is a bad request. */
export function workFilter(
  country: string | null | undefined,
  century: number | null | undefined,
  length?: ReadingLength | null,
): WorkFilter {
  if (country != null && !SLUG.test(country)) badInput('No such country');
  if (
    century != null &&
    (century === 0 || century < CENTURIES.min || century > CENTURIES.max)
  )
    badInput(
      `century must be from ${CENTURIES.min} to ${CENTURIES.max}, and not 0`,
    );
  return {
    country: country ?? undefined,
    century: century ?? undefined,
    length: length ?? undefined,
  };
}

/** The work's (as `w`) lead artist: credited first, at position 0 (a few have two there). */
function lead(kind: SalonKind): SQL {
  const k = SHOWN[kind];
  return sql`(SELECT c.artist_id FROM ${k.credits} c WHERE c.${k.owner} = w.id AND c.position = 0
    ORDER BY c.artist_id LIMIT 1)`;
}

/**
 * The work's century: by its year, or (undated) by when its lead artist was 40, within their
 * life. 1900 is in the 19th century; year -1 in the 1st BCE (-1).
 */
export function centuryOf(kind: SalonKind): SQL {
  const year = sql`COALESCE(w.year_from, (SELECT CASE
      WHEN a.birth_year IS NULL THEN a.death_year - 10
      ELSE LEAST(a.birth_year + 40, COALESCE(a.death_year, a.birth_year + 40)) END
    FROM artists a WHERE a.id = ${lead(kind)}))`;
  return sql`(CASE WHEN ${year} > 0 THEN (${year} - 1) / 100 + 1
    ELSE -((-${year} - 1) / 100 + 1) END)`;
}

/*
 * Both filters are written so Postgres can estimate them: a join through the lead credit, and a
 * range of years on an indexed column. Filtering on a computed century or a subquery, it expected
 * six paintings of 3,000 and chose loops that took seconds.
 */
function byCountry(kind: SalonKind, country: string | undefined): SQL {
  const k = SHOWN[kind];
  return country === undefined
    ? sql`TRUE`
    : sql`EXISTS (SELECT 1 FROM ${k.credits} c
        JOIN artist_countries ac ON ac.artist_id = c.artist_id
        JOIN countries k ON k.id = ac.country_id
        WHERE c.${k.owner} = w.id AND c.position = 0 AND k.slug = ${country})`;
}

/** The years of a century: 1801–1900 for the 19th, -100 to -1 for the 1st BCE. */
export function centuryYears(century: number): [number, number] {
  return century > 0
    ? [(century - 1) * 100 + 1, century * 100]
    : [century * 100, (century + 1) * 100 - 1];
}

function byCentury(kind: SalonKind, century: number | undefined): SQL {
  if (century === undefined) return sql`TRUE`;
  const [from, to] = centuryYears(century);
  return sql`(w.year_from BETWEEN ${from} AND ${to}
    OR (w.year_from IS NULL AND ${centuryOf(kind)} = ${century}))`;
}

/** The works (as `w`) of the kind from the country and century given. */
export function filterWorks(kind: SalonKind, filter: WorkFilter): SQL {
  const length = kind === 'novel' ? byLength(filter.length) : sql`TRUE`;
  return sql`${byCountry(kind, filter.country)} AND ${byCentury(kind, filter.century)} AND ${length}`;
}

/**
 * Fewer minutes than this is a stub, not a novel: a contents or title page that some sources
 * (Wikisource above all) give as the whole book. It doesn't count towards a length.
 */
export const STUB_MINUTES = 8;

/**
 * A novel's (as `w`) reading time in minutes: its fullest ready epub's, by its words (an edition
 * can be a stub, the other the whole text). Null while no book's words are counted.
 */
export const novelMinutes = sql`(SELECT max(b.reading_minutes) FROM book_novels bn
  JOIN books b ON b.id = bn.book_id JOIN document_uploads d ON d.id = b.document_id
  WHERE bn.novel_id = w.id AND d.status = 'ready' AND d.format = 'epub'
    AND b.reading_minutes >= ${STUB_MINUTES} AND b.withdrawn_reason IS NULL)`;

/** The novels (as `w`) that take as long as `length` to read. */
export function byLength(length: ReadingLength | undefined): SQL {
  if (length === undefined) return sql`TRUE`;
  return length === ReadingLength.LONGER
    ? sql`${novelMinutes} > ${LENGTH_MINUTES.THREE_HOURS}`
    : sql`${novelMinutes} <= ${LENGTH_MINUTES[length]}`;
}

/**
 * How many novels `where` matches of each length, within the other filters: each length counts
 * every novel up to it ("an hour" includes "ten minutes"), LONGER the rest.
 */
export async function lengthFacet(
  db: Database,
  where: SQL,
  filter: WorkFilter,
): Promise<{ length: ReadingLength; works: number }[]> {
  const counts = Object.entries(LENGTH_MINUTES).map(
    ([name, max]) =>
      sql`count(*) FILTER (WHERE m <= ${max})::int AS ${sql.raw(`"${name}"`)}`,
  );
  const rows = await db.execute<Record<string, number>>(sql`
    SELECT ${sql.join(counts, sql`, `)},
      count(*) FILTER (WHERE m > ${LENGTH_MINUTES.THREE_HOURS})::int AS "LONGER"
    FROM (SELECT ${novelMinutes} AS m FROM novels w
      WHERE ${where} AND ${filterWorks('novel', { ...filter, length: undefined })}) x`);
  const row = rows.rows[0] ?? {};
  return Object.values(ReadingLength).map((length) => ({
    length,
    works: Number(row[length] ?? 0),
  }));
}

/**
 * How many works `where` matches in each country and century, each counted within the other
 * filter, so a reader sees what choosing one more leaves.
 */
export async function facets(
  db: Database,
  kind: SalonKind,
  where: SQL,
  filter: WorkFilter,
): Promise<Facets> {
  const k = SHOWN[kind];
  const [countries, centuries] = await Promise.all([
    db.execute<Term & { works: number } & Record<string, unknown>>(sql`
      SELECT k.slug, k.names, count(DISTINCT w.id)::int AS works FROM ${k.table} w
      JOIN ${k.credits} c ON c.${k.owner} = w.id AND c.position = 0
      JOIN artist_countries ac ON ac.artist_id = c.artist_id
      JOIN countries k ON k.id = ac.country_id
      WHERE ${where} AND ${byCentury(kind, filter.century)}
      GROUP BY k.slug, k.names
      ORDER BY k.slug = ${filter.country ?? ''} DESC, works DESC, k.slug LIMIT 24`),
    db.execute<{ century: number; works: number }>(sql`
      SELECT century, count(*)::int AS works FROM (
        SELECT ${centuryOf(kind)} AS century FROM ${k.table} w
        WHERE ${where} AND ${byCountry(kind, filter.country)}
      ) x WHERE century IS NOT NULL GROUP BY century ORDER BY century`),
  ]);
  return { countries: countries.rows, centuries: centuries.rows };
}
