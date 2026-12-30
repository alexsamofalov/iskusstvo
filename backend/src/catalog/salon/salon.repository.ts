import { Inject, Injectable } from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../../db/db.module.js';
import type { Term } from '../shared/catalog.types.js';

/**
 * Many tracks still carry the name of the file they came from ("06 27 OCTOBRE 2018.mp3",
 * "NEW01_T271", "Side B"): a salon shows only titles that read like a work's name.
 */
const CLEAN_TITLE = String.raw`[_~,]|\.(mp3|ogg|flac|wav)|^[0-9]|\(rec\.|Side [AB]|[A-Z]{4,}| - .* - |[A-Za-z][0-9]{3,}`;

/**
 * The kinds a salon shows, with what makes one ready to show. Every pick is enriched, so it
 * has a text about it.
 */
const KINDS = {
  painting: {
    table: sql.raw('paintings'),
    moods: sql.raw('painting_moods'),
    owner: sql.raw('painting_id'),
    // Shown as a picture: its image must be ready.
    ready: sql`EXISTS (SELECT 1 FROM image_uploads i WHERE i.id = w.image_id AND i.status = 'ready')`,
  },
  track: {
    table: sql.raw('music_tracks'),
    moods: sql.raw('music_track_moods'),
    owner: sql.raw('track_id'),
    ready: sql`EXISTS (SELECT 1 FROM audio_uploads a WHERE a.id = w.audio_id AND a.status = 'ready')
      AND NOT EXISTS (SELECT 1 FROM music_track_translations t
        WHERE t.track_id = w.id AND t.locale = 'en' AND t.title ~ ${CLEAN_TITLE})`,
  },
  poem: {
    table: sql.raw('poems'),
    moods: sql.raw('poem_moods'),
    owner: sql.raw('poem_id'),
    // Quoted on the page: it needs a text, and a short one fits.
    ready: sql`EXISTS (SELECT 1 FROM poem_texts t WHERE t.poem_id = w.id AND length(t.text) BETWEEN 1 AND 4000)`,
  },
  novel: {
    table: sql.raw('novels'),
    moods: sql.raw('novel_moods'),
    owner: sql.raw('novel_id'),
    // Read in the app: one of its books must have a ready epub.
    ready: sql`EXISTS (
      SELECT 1 FROM book_novels bn JOIN books b ON b.id = bn.book_id
      JOIN document_uploads d ON d.id = b.document_id
      WHERE bn.novel_id = w.id AND d.status = 'ready' AND d.format = 'epub')`,
  },
} as const;

export type SalonKind = keyof typeof KINDS;

export interface SalonPicks {
  mood: Term | null;
  painting?: string;
  track?: string;
  poem?: string;
  novel?: string;
  dialogue: string[];
  set: { painting?: string; track?: string; poem?: string };
}

export interface Listening {
  /** The composers with the most music to play, most first. */
  composers: { slug: string; tracks: number }[];
  /** The moods there is music to play in, most first. */
  moods: (Term & { tracks: number })[];
  /** Music to play, by the filters. */
  tracks: string[];
  /** How many tracks the filters match. */
  total: number;
}

export interface Library {
  /** The moods there are novels or poems in, most first. */
  moods: (Term & { works: number })[];
  novels: string[];
  poems: string[];
  novelTotal: number;
  poemTotal: number;
}

export interface Gallery {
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
@Injectable()
export class SalonRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async picks(seed: string, mood?: string): Promise<SalonPicks> {
    const [painting] = await this.pick('painting', seed, mood, 1);
    const [track] = await this.pick('track', seed, mood, 1);
    const [poem] = await this.pick('poem', seed, mood, 1);
    const [novel] = await this.pick('novel', seed, mood, 1);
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
    filter: { mood?: string; composer?: string },
    first: number,
  ): Promise<Listening> {
    const playable = sql`${KINDS.track.ready} AND w.enriched_at IS NOT NULL`;
    const byComposer = filter.composer
      ? sql`EXISTS (SELECT 1 FROM music_track_artists c JOIN artists a ON a.id = c.artist_id
          WHERE c.track_id = w.id AND c.position = 0 AND a.slug = ${filter.composer})`
      : sql`TRUE`;
    const byMood = filter.mood
      ? sql`EXISTS (SELECT 1 FROM music_track_moods l JOIN moods m ON m.id = l.mood_id
          WHERE l.track_id = w.id AND m.slug = ${filter.mood})`
      : sql`TRUE`;
    const composers = await this.db.execute<{ slug: string; tracks: number }>(sql`
      SELECT a.slug, count(*)::int AS tracks FROM music_tracks w
      JOIN music_track_artists c ON c.track_id = w.id AND c.position = 0
      JOIN artists a ON a.id = c.artist_id
      WHERE ${playable}
      GROUP BY a.slug ORDER BY tracks DESC, a.slug LIMIT 8`);
    const moods = await this.db.execute<Term & { tracks: number } & Record<string, unknown>>(sql`
      SELECT m.slug, m.names, count(*)::int AS tracks FROM music_tracks w
      JOIN music_track_moods l ON l.track_id = w.id JOIN moods m ON m.id = l.mood_id
      WHERE ${playable} AND ${byComposer}
      GROUP BY m.slug, m.names ORDER BY tracks DESC, m.slug LIMIT 12`);
    const where = sql`${playable} AND ${byComposer} AND ${byMood}`;
    const total = await this.db.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM music_tracks w WHERE ${where}`,
    );
    // A stable order for each choice, so the list doesn't reshuffle between visits.
    const seed = `${filter.mood ?? ''}:${filter.composer ?? ''}`;
    const tracks = await this.db.execute<{ slug: string }>(sql`
      SELECT w.slug FROM music_tracks w WHERE ${where}
      ORDER BY md5(w.id::text || ${seed}) LIMIT ${first}`);
    return {
      composers: composers.rows,
      moods: moods.rows,
      tracks: tracks.rows.map((r) => r.slug),
      total: total.rows[0]?.n ?? 0,
    };
  }

  /** Novels with an epub to read and poems with a text, in a mood when one is given. */
  async library(mood: string | undefined, first: number): Promise<Library> {
    const kinds = ['novel', 'poem'] as const;
    const [novels, poems] = await Promise.all(
      kinds.map(async (kind) => {
        const where = this.readyIn(kind, mood);
        const k = KINDS[kind];
        const total = await this.db.execute<{ n: number }>(
          sql`SELECT count(*)::int AS n FROM ${k.table} w WHERE ${where}`,
        );
        // Alphabetical by slug, which starts with the title.
        const rows = await this.db.execute<{ slug: string }>(
          sql`SELECT w.slug FROM ${k.table} w WHERE ${where} ORDER BY w.slug LIMIT ${first}`,
        );
        return {
          slugs: rows.rows.map((r) => r.slug),
          total: total.rows[0]?.n ?? 0,
        };
      }),
    );
    const moods = await this.db.execute<
      Term & { works: number } & Record<string, unknown>
    >(sql`
      SELECT m.slug, m.names, count(*)::int AS works FROM moods m
      JOIN (
        SELECT l.mood_id FROM novel_moods l JOIN novels w ON w.id = l.novel_id
        WHERE ${this.readyIn('novel', undefined)}
        UNION ALL
        SELECT l.mood_id FROM poem_moods l JOIN poems w ON w.id = l.poem_id
        WHERE ${this.readyIn('poem', undefined)}
      ) x ON x.mood_id = m.id
      GROUP BY m.slug, m.names ORDER BY works DESC, m.slug LIMIT 12`);
    return {
      moods: moods.rows,
      novels: novels!.slugs,
      poems: poems!.slugs,
      novelTotal: novels!.total,
      poemTotal: poems!.total,
    };
  }

  /**
   * Paintings ready to show, by mood and style, in a stable order that goes round the painters,
   * the best-known first (their rank among the world's painters). Mood and style counts are within
   * the other filter.
   */
  async gallery(
    filter: { mood?: string; style?: string },
    first: number,
    offset: number,
    seed: string,
  ): Promise<Gallery> {
    const byStyle = (style: string | undefined) =>
      style
        ? sql`EXISTS (SELECT 1 FROM painting_styles l JOIN styles s ON s.id = l.style_id
            WHERE l.painting_id = w.id AND s.slug = ${style})`
        : sql`TRUE`;
    const where = sql`${this.readyIn('painting', filter.mood)} AND ${byStyle(filter.style)}`;
    const rank = sql`(SELECT min(a.top_rank) FROM painting_artists c JOIN artists a ON a.id = c.artist_id
      WHERE c.painting_id = w.id)`;
    const [paintings, total, featured, moods, styles] = await Promise.all([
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
        WHERE ${this.readyIn('painting', undefined)} AND ${byStyle(filter.style)}
        GROUP BY m.slug, m.names ORDER BY works DESC, m.slug LIMIT 12`),
      this.db.execute<Term & { works: number } & Record<string, unknown>>(sql`
        SELECT s.slug, s.names, count(*)::int AS works FROM paintings w
        JOIN painting_styles l ON l.painting_id = w.id JOIN styles s ON s.id = l.style_id
        WHERE ${this.readyIn('painting', filter.mood)}
        GROUP BY s.slug, s.names ORDER BY works DESC, s.slug LIMIT 16`),
    ]);
    return {
      featured: featured.rows.map((r) => r.slug),
      paintings: paintings.rows.map((r) => r.slug),
      total: total.rows[0]?.n ?? 0,
      moods: moods.rows,
      styles: styles.rows,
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
  ): Promise<string[]> {
    const k = KINDS[kind];
    const conditions: SQL[] = [this.readyIn(kind, mood)];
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
