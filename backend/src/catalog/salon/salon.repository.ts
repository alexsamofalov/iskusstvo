import { Inject, Injectable } from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../../db/db.module.js';
import type { Term } from '../shared/catalog.types.js';
import {
  byLength,
  facets,
  filterWorks,
  artistsFound,
  lastWordStarts,
  lengthFacet,
  nameMatches,
  type Facets,
  type ReadingLength,
  type WorkFilter,
} from './browse.js';
import { SHOWN as KINDS, type SalonKind } from './shown.js';

export type { SalonKind } from './shown.js';

export interface SalonPicks {
  mood: Term | null;
  painting?: string;
  track?: string;
  poem?: string;
  novel?: string;
  dialogue: string[];
  set: { painting?: string; track?: string; poem?: string };
}

export interface Listening extends Facets {
  /** The composers with the most music to play, most first. */
  composers: { slug: string; tracks: number }[];
  /** The moods there is music to play in, most first. */
  moods: (Term & { tracks: number })[];
  /** Music to play, by the filters. */
  tracks: string[];
  /** How many tracks the filters match. */
  total: number;
}

export interface Shelf extends Facets {
  /** Novels of each reading length within the other choices; none on a shelf of poems. */
  lengths: { length: ReadingLength; works: number }[];
  /** The moods there are works in, within the country and century, most first. */
  moods: (Term & { works: number })[];
  works: string[];
  total: number;
}

export interface Gallery extends Facets {
  /** A few paintings by well-known painters, different each day: the mosaic at the top. */
  featured: string[];
  paintings: string[];
  total: number;
  moods: (Term & { works: number })[];
  styles: (Term & { works: number })[];
}

export interface Pairing {
  mood: Term | null;
  track?: string;
  poem?: string;
}

/**
 * Picks works by a seed: the same seed gives the same works, so a day's salon is the same for
 * everyone and changes at midnight. Only works ready to show are picked.
 */
/** An artist or a work a search suggests: what to show of it, in the locale asked. */
export type Suggestion =
  | {
      type: 'artist';
      slug: string;
      name: string;
      birthYear: number | null;
      deathYear: number | null;
      works: number;
    }
  | {
      type: 'work';
      slug: string;
      name: string;
      artistName: string | null;
      year: number | null;
    };

@Injectable()
export class SalonRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /** The day's picks, in the mood given; the novel (only) as long to read as `length`. */
  async picks(
    seed: string,
    mood?: string,
    length?: ReadingLength,
  ): Promise<SalonPicks> {
    const [painting] = await this.pick('painting', seed, mood, 1);
    const [track] = await this.pick('track', seed, mood, 1);
    const [poem] = await this.pick('poem', seed, mood, 1);
    const [novel] = await this.pick(
      'novel',
      seed,
      mood,
      1,
      [],
      byLength(length),
    );
    const theme = mood ? await this.mood(mood) : await this.moodOfTheDay(seed);
    const exclude = [painting, track, poem].filter(
      (s): s is string => s !== undefined,
    );
    const setPainting = theme
      ? await this.pick('painting', `${seed}:set`, theme.slug, 3, exclude)
      : [];
    const [setTrack] = theme
      ? await this.pick('track', `${seed}:set`, theme.slug, 1, exclude)
      : [];
    const [setPoem] = theme
      ? await this.pick('poem', `${seed}:set`, theme.slug, 1, exclude)
      : [];
    return {
      mood: theme,
      painting,
      track,
      poem,
      novel,
      // Two paintings in one mood, hung side by side.
      dialogue: setPainting.slice(1, 3),
      set: { painting: setPainting[0], track: setTrack, poem: setPoem },
    };
  }

  /** A track and a poem in the painting's mood, the mood it shares with most works first. */
  async pairsWith(paintingSlug: string): Promise<Pairing | undefined> {
    const found = await this.db.execute<{ id: string }>(
      sql`SELECT id FROM paintings WHERE slug = ${paintingSlug}`,
    );
    const id = found.rows[0]?.id;
    if (id === undefined) return undefined;
    const moods = await this.db.execute<Term & Record<string, unknown>>(sql`
      SELECT m.slug, m.names FROM painting_moods pm JOIN moods m ON m.id = pm.mood_id
      WHERE pm.painting_id = ${id}
      ORDER BY (SELECT count(*) FROM music_track_moods x WHERE x.mood_id = m.id)
             + (SELECT count(*) FROM poem_moods x WHERE x.mood_id = m.id) DESC, m.slug`);
    for (const mood of moods.rows) {
      const [track] = await this.pick('track', paintingSlug, mood.slug, 1);
      const [poem] = await this.pick('poem', paintingSlug, mood.slug, 1);
      if (track !== undefined || poem !== undefined)
        return { mood, track, poem };
    }
    return { mood: null };
  }

  /**
   * Music ready to play (audio, a real title, a text about it), with the composers and moods
   * to choose it by. Moods count the composer's music when one is chosen.
   */
  async listening(
    filter: WorkFilter & { mood?: string; composer?: string },
    first: number,
  ): Promise<Listening> {
    const ready = sql`${KINDS.track.ready} AND w.enriched_at IS NOT NULL`;
    const playable = sql`${ready} AND ${filterWorks('track', filter)}`;
    const byComposer = filter.composer
      ? sql`EXISTS (SELECT 1 FROM music_track_artists c JOIN artists a ON a.id = c.artist_id
          WHERE c.track_id = w.id AND c.position = 0 AND a.slug = ${filter.composer})`
      : sql`TRUE`;
    const byMood = filter.mood
      ? sql`EXISTS (SELECT 1 FROM music_track_moods l JOIN moods m ON m.id = l.mood_id
          WHERE l.track_id = w.id AND m.slug = ${filter.mood})`
      : sql`TRUE`;
    const composers = await this.db.execute<{
      slug: string;
      tracks: number;
    }>(sql`
      SELECT a.slug, count(*)::int AS tracks FROM music_tracks w
      JOIN music_track_artists c ON c.track_id = w.id AND c.position = 0
      JOIN artists a ON a.id = c.artist_id
      WHERE ${playable}
      GROUP BY a.slug ORDER BY tracks DESC, a.slug LIMIT 8`);
    const moods = await this.db.execute<
      Term & { tracks: number } & Record<string, unknown>
    >(sql`
      SELECT m.slug, m.names, count(*)::int AS tracks FROM music_tracks w
      JOIN music_track_moods l ON l.track_id = w.id JOIN moods m ON m.id = l.mood_id
      WHERE ${playable} AND ${byComposer}
      GROUP BY m.slug, m.names ORDER BY tracks DESC, m.slug LIMIT 12`);
    const where = sql`${playable} AND ${byComposer} AND ${byMood}`;
    const facet = await facets(
      this.db,
      'track',
      sql`${ready} AND ${byComposer} AND ${byMood}`,
      filter,
    );
    const total = await this.db.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM music_tracks w WHERE ${where}`,
    );
    // A stable order for each choice, so the list doesn't reshuffle between visits.
    const seed = `${filter.mood ?? ''}:${filter.composer ?? ''}:${filter.country ?? ''}:${filter.century ?? ''}`;
    const tracks = await this.db.execute<{ slug: string }>(sql`
      SELECT w.slug FROM music_tracks w WHERE ${where}
      ORDER BY md5(w.id::text || ${seed}) LIMIT ${first}`);
    return {
      composers: composers.rows,
      moods: moods.rows,
      tracks: tracks.rows.map((r) => r.slug),
      total: total.rows[0]?.n ?? 0,
      ...facet,
    };
  }

  /**
   * Novels with an epub to read, or poems with a text: by mood, country and century, a page at a
   * time, alphabetically (a slug starts with the title).
   */
  async shelf(
    kind: 'novel' | 'poem',
    filter: WorkFilter & { mood?: string },
    first: number,
    offset: number,
  ): Promise<Shelf> {
    const k = KINDS[kind];
    const where = sql`${this.readyIn(kind, filter.mood)} AND ${filterWorks(kind, filter)}`;
    const length = kind === 'novel' ? byLength(filter.length) : sql`TRUE`;
    const [rows, total, moods, facet, lengths] = await Promise.all([
      this.db.execute<{ slug: string }>(
        sql`SELECT w.slug FROM ${k.table} w WHERE ${where}
          ORDER BY w.slug LIMIT ${first} OFFSET ${offset}`,
      ),
      this.db.execute<{ n: number }>(
        sql`SELECT count(*)::int AS n FROM ${k.table} w WHERE ${where}`,
      ),
      this.db.execute<Term & { works: number } & Record<string, unknown>>(sql`
        SELECT m.slug, m.names, count(*)::int AS works FROM ${k.table} w
        JOIN ${k.moods} l ON l.${k.owner} = w.id JOIN moods m ON m.id = l.mood_id
        WHERE ${this.readyIn(kind, undefined)} AND ${filterWorks(kind, filter)}
        GROUP BY m.slug, m.names ORDER BY works DESC, m.slug LIMIT 12`),
      facets(
        this.db,
        kind,
        sql`${this.readyIn(kind, filter.mood)} AND ${length}`,
        filter,
      ),
      kind === 'novel'
        ? lengthFacet(this.db, this.readyIn(kind, filter.mood), filter)
        : Promise.resolve([]),
    ]);
    return {
      works: rows.rows.map((r) => r.slug),
      total: total.rows[0]?.n ?? 0,
      moods: moods.rows,
      ...facet,
      lengths,
    };
  }

  /**
   * Paintings ready to show, by mood and style, in a stable order that goes round the painters,
   * the best-known first (their rank among the world's painters). Mood and style counts are within
   * the other filter.
   */
  async gallery(
    filter: WorkFilter & { mood?: string; style?: string },
    first: number,
    offset: number,
    seed: string,
  ): Promise<Gallery> {
    const from = filterWorks('painting', filter);
    const byStyle = (style: string | undefined) =>
      style
        ? sql`EXISTS (SELECT 1 FROM painting_styles l JOIN styles s ON s.id = l.style_id
            WHERE l.painting_id = w.id AND s.slug = ${style})`
        : sql`TRUE`;
    const where = sql`${this.readyIn('painting', filter.mood)} AND ${byStyle(filter.style)} AND ${from}`;
    const rank = sql`(SELECT min(a.top_rank) FROM painting_artists c JOIN artists a ON a.id = c.artist_id
      WHERE c.painting_id = w.id)`;
    const [paintings, total, featured, moods, styles, facet] =
      await Promise.all([
        // Each painter's first work (best-known painters first), then each one's second…, so a
        // page hangs many painters rather than one painter's whole room.
        this.db.execute<{ slug: string }>(sql`
        SELECT slug FROM (
          SELECT w.slug, ${rank} AS rank, md5(w.id::text) AS shuffle,
            row_number() OVER (
              PARTITION BY (SELECT c.artist_id FROM painting_artists c
                WHERE c.painting_id = w.id ORDER BY c.position LIMIT 1)
              ORDER BY md5(w.id::text)) AS round
          FROM paintings w WHERE ${where}
        ) hung
        ORDER BY round, rank ASC NULLS LAST, shuffle LIMIT ${first} OFFSET ${offset}`),
        this.db.execute<{ n: number }>(
          sql`SELECT count(*)::int AS n FROM paintings w WHERE ${where}`,
        ),
        this.db.execute<{ slug: string }>(sql`
        SELECT w.slug FROM paintings w WHERE ${where} AND ${rank} <= 100
        ORDER BY md5(w.id::text || ${seed}) LIMIT 5`),
        this.db.execute<Term & { works: number } & Record<string, unknown>>(sql`
        SELECT m.slug, m.names, count(*)::int AS works FROM paintings w
        JOIN painting_moods l ON l.painting_id = w.id JOIN moods m ON m.id = l.mood_id
        WHERE ${this.readyIn('painting', undefined)} AND ${byStyle(filter.style)} AND ${from}
        GROUP BY m.slug, m.names ORDER BY works DESC, m.slug LIMIT 12`),
        this.db.execute<Term & { works: number } & Record<string, unknown>>(sql`
        SELECT s.slug, s.names, count(*)::int AS works FROM paintings w
        JOIN painting_styles l ON l.painting_id = w.id JOIN styles s ON s.id = l.style_id
        WHERE ${this.readyIn('painting', filter.mood)} AND ${from}
        GROUP BY s.slug, s.names ORDER BY works DESC, s.slug LIMIT 16`),
        facets(
          this.db,
          'painting',
          sql`${this.readyIn('painting', filter.mood)} AND ${byStyle(filter.style)}`,
          filter,
        ),
      ]);
    return {
      featured: featured.rows.map((r) => r.slug),
      paintings: paintings.rows.map((r) => r.slug),
      total: total.rows[0]?.n ?? 0,
      moods: moods.rows,
      styles: styles.rows,
      ...facet,
    };
  }

  /** A painting to look at while a track plays: in its mood shared with most paintings. */
  async paintingFor(trackSlug: string): Promise<string | undefined> {
    const moods = await this.db.execute<{ slug: string }>(sql`
      SELECT m.slug FROM music_tracks t
      JOIN music_track_moods l ON l.track_id = t.id JOIN moods m ON m.id = l.mood_id
      WHERE t.slug = ${trackSlug}
      ORDER BY (SELECT count(*) FROM painting_moods x WHERE x.mood_id = m.id) DESC, m.slug`);
    for (const { slug } of moods.rows) {
      const [painting] = await this.pick('painting', trackSlug, slug, 1);
      if (painting !== undefined) return painting;
    }
    return undefined;
  }

  /** Works of a kind ready to show (as `w`), in the mood when one is given. */
  /**
   * What a search box suggests for `text` among works of a kind ready to show: artists
   * credited on them first (best known first), then the works themselves, `first` in all. A
   * name matches when one of its words starts with the text, accents and case aside.
   */
  async suggest(
    kind: SalonKind,
    text: string,
    first: number,
    locale: string,
  ): Promise<Suggestion[]> {
    const k = KINDS[kind];
    const ready = this.readyIn(kind, undefined);
    const starts = (name: SQL) =>
      sql`unaccent(lower(${name})) LIKE unaccent(lower(${text}::text)) || '%'`;
    const artists = await this.db.execute<
      Omit<Extract<Suggestion, { type: 'artist' }>, 'type'>
    >(sql`
      SELECT a.slug, coalesce(l.name, e.name, a.slug) AS name, a.birth_year AS "birthYear",
        a.death_year AS "deathYear", count(DISTINCT w.id)::int AS works
      FROM artists a
      JOIN ${k.credits} c ON c.artist_id = a.id
      JOIN ${k.table} w ON w.id = c.${k.owner}
      LEFT JOIN artist_translations l ON l.artist_id = a.id AND l.locale = ${locale}
      LEFT JOIN artist_translations e ON e.artist_id = a.id AND e.locale = 'en'
      WHERE ${ready} AND a.id IN (${artistsFound(text)})
      GROUP BY a.id, l.name, e.name
      ORDER BY ${lastWordStarts(sql`coalesce(l.name, e.name, a.slug)`, text)} DESC,
        ${nameMatches(sql`coalesce(l.name, e.name, a.slug)`, text)} DESC,
        a.${k.rank} ASC NULLS LAST, a.popularity DESC NULLS LAST, works DESC, name
      LIMIT ${first}`);
    const left = first - artists.rows.length;
    const works =
      left > 0
        ? await this.db.execute<
            Omit<Extract<Suggestion, { type: 'work' }>, 'type'>
          >(sql`
            SELECT w.slug, coalesce(l.${k.title}, e.${k.title}, w.slug) AS name,
              (SELECT coalesce(al.name, ae.name) FROM ${k.credits} c
                LEFT JOIN artist_translations al ON al.artist_id = c.artist_id AND al.locale = ${locale}
                LEFT JOIN artist_translations ae ON ae.artist_id = c.artist_id AND ae.locale = 'en'
                WHERE c.${k.owner} = w.id ORDER BY c.position, c.artist_id LIMIT 1) AS "artistName",
              w.year_from AS year
            FROM ${k.table} w
            LEFT JOIN ${k.names} l ON l.${k.owner} = w.id AND l.locale = ${locale}
            LEFT JOIN ${k.names} e ON e.${k.owner} = w.id AND e.locale = 'en'
            WHERE ${ready} AND w.id IN (SELECT t.${k.owner} FROM ${k.names} t
              WHERE t.locale = 'en' AND ${nameMatches(sql`t.${k.title}`, text)})
            ORDER BY ${starts(sql`coalesce(l.${k.title}, e.${k.title})`)} DESC,
              (SELECT min(a.${k.rank}) FROM ${k.credits} c JOIN artists a ON a.id = c.artist_id
                WHERE c.${k.owner} = w.id AND c.position = 0) ASC NULLS LAST,
              name
            LIMIT ${left}`)
        : { rows: [] };
    return [
      ...artists.rows.map((a) => ({ type: 'artist' as const, ...a })),
      ...works.rows.map((w) => ({ type: 'work' as const, ...w })),
    ];
  }

  private readyIn(kind: SalonKind, mood: string | undefined): SQL {
    const k = KINDS[kind];
    const conditions: SQL[] = [k.ready, sql`w.enriched_at IS NOT NULL`];
    if (mood !== undefined)
      conditions.push(sql`EXISTS (
        SELECT 1 FROM ${k.moods} l JOIN moods m ON m.id = l.mood_id
        WHERE l.${k.owner} = w.id AND m.slug = ${mood})`);
    return sql.join(conditions, sql` AND `);
  }

  private async pick(
    kind: SalonKind,
    seed: string,
    mood: string | undefined,
    n: number,
    exclude: string[] = [],
    where: SQL = sql`TRUE`,
  ): Promise<string[]> {
    const k = KINDS[kind];
    const conditions: SQL[] = [this.readyIn(kind, mood), where];
    if (exclude.length)
      conditions.push(
        sql`w.slug NOT IN (${sql.join(
          exclude.map((s) => sql`${s}`),
          sql`, `,
        )})`,
      );
    const rows = await this.db.execute<{ slug: string }>(sql`
      SELECT w.slug FROM ${k.table} w
      WHERE ${sql.join(conditions, sql` AND `)}
      ORDER BY md5(w.id::text || ${seed}) LIMIT ${n}`);
    return rows.rows.map((r) => r.slug);
  }

  private async mood(slug: string): Promise<Term | null> {
    const rows = await this.db.execute<Term & Record<string, unknown>>(
      sql`SELECT slug, names FROM moods WHERE slug = ${slug}`,
    );
    return rows.rows[0] ?? null;
  }

  /** A mood that has paintings, music and a poem to fill a set. */
  private async moodOfTheDay(seed: string): Promise<Term | null> {
    const rows = await this.db.execute<Term & Record<string, unknown>>(sql`
      SELECT m.slug, m.names FROM moods m
      WHERE (SELECT count(*) FROM painting_moods x WHERE x.mood_id = m.id) >= 3
        AND EXISTS (SELECT 1 FROM music_track_moods x WHERE x.mood_id = m.id)
        AND EXISTS (SELECT 1 FROM poem_moods x WHERE x.mood_id = m.id)
      ORDER BY md5(m.slug || ${seed}) LIMIT 1`);
    return rows.rows[0] ?? null;
  }
}
