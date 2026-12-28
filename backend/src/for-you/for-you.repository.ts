import { Inject, Injectable } from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';
import { SHOWN, type SalonKind } from '../catalog/salon/shown.js';
import { DRIZZLE, type Database } from '../db/db.module.js';

/** The link tables a kind of work is related by, named for raw SQL. */
const LINKS = {
  painting: {
    owner: sql.raw('painting_id'),
    artists: sql.raw('painting_artists'),
    styles: sql.raw('painting_styles'),
    moods: sql.raw('painting_moods'),
    keywords: sql.raw('painting_keywords'),
  },
  track: {
    owner: sql.raw('track_id'),
    artists: sql.raw('music_track_artists'),
    styles: sql.raw('music_track_styles'),
    moods: sql.raw('music_track_moods'),
    keywords: sql.raw('music_track_keywords'),
  },
  poem: {
    owner: sql.raw('poem_id'),
    artists: sql.raw('poem_artists'),
    styles: sql.raw('poem_styles'),
    moods: sql.raw('poem_moods'),
    keywords: sql.raw('poem_keywords'),
  },
  novel: {
    owner: sql.raw('novel_id'),
    artists: sql.raw('novel_artists'),
    styles: sql.raw('novel_styles'),
    moods: sql.raw('novel_moods'),
    keywords: sql.raw('novel_keywords'),
  },
} as const satisfies Record<SalonKind, unknown>;

export type FeedKind = keyof typeof LINKS;
export const FEED_KINDS = Object.keys(LINKS) as FeedKind[];

/**
 * How much a shared term counts. An artist the member liked (or liked a work of) counts most; a
 * keyword by both works' weights (1–10, read as tenths); a mood least, as most works share one.
 */
const WEIGHT = { artist: 4, style: 2, mood: 1 };
/** Each further work of the same artist counts this much less, so the feed goes round them. */
const SAME_ARTIST = 0.75;
/** A keyword of a liked artist has no weight of its own: it counts as a middling one. */
const ARTIST_KEYWORD = 0.5;

/** The works a member liked, as `(kind, item_id)`: what their feed starts from. */
export function likedBy(userId: string | null): SQL {
  return sql`SELECT kind::text AS kind, item_id FROM likes
    WHERE user_id = ${userId ?? '00000000-0000-0000-0000-000000000000'}::uuid`;
}

/**
 * What some works (`from`: rows of `(kind, item_id)`, as `liked`) say someone cares for: their
 * artists, styles, moods and keywords, weighted.
 */
function taste(from: SQL): SQL {
  const each = (pick: (k: (typeof LINKS)[FeedKind], kind: FeedKind) => SQL) =>
    sql.join(
      FEED_KINDS.map((kind) => pick(LINKS[kind], kind)),
      sql` UNION ALL `,
    );
  return sql`
    liked AS (${from}),
    taste_artist AS (
      SELECT artist_id, count(*)::float AS w FROM (
        ${each(
          (k, kind) => sql`SELECT x.artist_id FROM liked l JOIN ${k.artists} x
          ON l.kind = ${kind} AND x.${k.owner} = l.item_id`,
        )}
        UNION ALL SELECT item_id FROM liked WHERE kind = 'artist'
      ) t GROUP BY artist_id
    ),
    taste_style AS (
      SELECT style_id, count(*)::float AS w FROM (
        ${each(
          (k, kind) => sql`SELECT x.style_id FROM liked l JOIN ${k.styles} x
          ON l.kind = ${kind} AND x.${k.owner} = l.item_id`,
        )}
        UNION ALL SELECT x.style_id FROM liked l JOIN artist_styles x
          ON l.kind = 'artist' AND x.artist_id = l.item_id
      ) t GROUP BY style_id
    ),
    taste_mood AS (
      SELECT mood_id, count(*)::float AS w FROM (
        ${each(
          (k, kind) => sql`SELECT x.mood_id FROM liked l JOIN ${k.moods} x
          ON l.kind = ${kind} AND x.${k.owner} = l.item_id`,
        )}
      ) t GROUP BY mood_id
    ),
    taste_keyword AS (
      SELECT keyword_id, sum(w)::float AS w FROM (
        ${each(
          (
            k,
            kind,
          ) => sql`SELECT x.keyword_id, x.weight / 10.0 AS w FROM liked l
          JOIN ${k.keywords} x ON l.kind = ${kind} AND x.${k.owner} = l.item_id`,
        )}
        UNION ALL SELECT x.keyword_id, ${ARTIST_KEYWORD} FROM liked l JOIN artist_keywords x
          ON l.kind = 'artist' AND x.artist_id = l.item_id
      ) t GROUP BY keyword_id
    )`;
}

export interface FeedRow {
  id: string;
  /** How related it is to the works it started from; 0 for a work unlike any of them. */
  score: number;
}

/**
 * Works for a member's endless feed. Each kind is ranked on its own, most related to what they
 * liked first (works they already liked left out), going round the artists; then by how many
 * members like it, then in a shuffled order fixed by `seed`. So a guest, or a member with no
 * likes yet, gets the most liked works first and then all the rest.
 */
@Injectable()
export class ForYouRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async hasLikes(userId: string): Promise<boolean> {
    const rows = await this.db.execute<{ one: number }>(
      sql`SELECT 1 AS one FROM likes WHERE user_id = ${userId}::uuid LIMIT 1`,
    );
    return rows.rows.length > 0;
  }

  /**
   * Works of a kind ranked by how much they share with the works `from` gives (`likedBy()`, or
   * any rows of `(kind, item_id)`), those left out. `onlyRelated` leaves out works that share
   * nothing; `where` (on `w`) narrows the works further.
   */
  async ranked(
    kind: FeedKind,
    from: SQL,
    seed: string,
    offset: number,
    limit: number,
    onlyRelated = false,
    where: SQL = sql`TRUE`,
  ): Promise<FeedRow[]> {
    const k = LINKS[kind];
    const shown = SHOWN[kind];
    const rows = await this.db.execute<{ id: string; score: number }>(sql`
      WITH ${taste(from)},
      related AS (
        SELECT id, sum(s) AS score FROM (
          SELECT x.${k.owner} AS id, ${WEIGHT.artist} * t.w AS s
            FROM ${k.artists} x JOIN taste_artist t USING (artist_id)
          UNION ALL SELECT x.${k.owner}, ${WEIGHT.style} * t.w
            FROM ${k.styles} x JOIN taste_style t USING (style_id)
          UNION ALL SELECT x.${k.owner}, ${WEIGHT.mood} * t.w
            FROM ${k.moods} x JOIN taste_mood t USING (mood_id)
          UNION ALL SELECT x.${k.owner}, t.w * x.weight / 10.0
            FROM ${k.keywords} x JOIN taste_keyword t USING (keyword_id)
        ) r GROUP BY id
      ),
      liked_by AS (
        SELECT item_id AS id, count(*) AS n FROM likes WHERE kind = ${kind} GROUP BY item_id
      ),
      candidates AS (
        SELECT w.id, coalesce(r.score, 0)::float AS score, coalesce(lb.n, 0) AS likes,
          md5(w.id::text || ${seed}) AS shuffle,
          (SELECT x.artist_id FROM ${k.artists} x WHERE x.${k.owner} = w.id
            ORDER BY x.position LIMIT 1) AS lead
        FROM ${shown.table} w
        LEFT JOIN related r ON r.id = w.id
        LEFT JOIN liked_by lb ON lb.id = w.id
        WHERE ${shown.ready} AND w.enriched_at IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM liked l WHERE l.kind = ${kind} AND l.item_id = w.id)
          AND (${!onlyRelated} OR r.score > 0) AND ${where}
      )
      SELECT id, score FROM (
        SELECT id, score, likes, shuffle,
          score * power(${SAME_ARTIST}, row_number() OVER (
            PARTITION BY coalesce(lead, id) ORDER BY score DESC, likes DESC, shuffle) - 1) AS rank
        FROM candidates
      ) c
      ORDER BY rank DESC, likes DESC, shuffle
      OFFSET ${offset} LIMIT ${limit}`);
    return rows.rows.map((r) => ({ id: r.id, score: Number(r.score) }));
  }
}
