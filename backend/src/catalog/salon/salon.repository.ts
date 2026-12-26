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

  private async pick(
    kind: SalonKind,
    seed: string,
    mood: string | undefined,
    n: number,
    exclude: string[] = [],
  ): Promise<string[]> {
    const k = KINDS[kind];
    const conditions: SQL[] = [k.ready, sql`w.enriched_at IS NOT NULL`];
    if (mood !== undefined)
      conditions.push(sql`EXISTS (
        SELECT 1 FROM ${k.moods} l JOIN moods m ON m.id = l.mood_id
        WHERE l.${k.owner} = w.id AND m.slug = ${mood})`);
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
