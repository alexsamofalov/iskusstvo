import {
  index,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { id, timestamps, yearColumns, yearRules, link } from './columns.js';
import { audioUploads, imageUploads } from './uploads.js';
import {
  languages,
  moods,
  styles,
  musicGenres,
  translations,
  weightedKeywords,
} from './lookups.js';
import { credits } from './artists.js';

/** A piece of music: a song, a movement, a recording. Albums come later. */
export const musicTracks = pgTable(
  'music_tracks',
  {
    id: id(),
    slug: text('slug').notNull(),
    /** 1804–1808 for a symphony. */
    ...yearColumns(),
    /** The mp3; one file belongs to one track. Null until one is linked. */
    audioId: uuid('audio_id').references(() => audioUploads.id),
    /** Cover art; tracks of one album can share it. */
    imageId: uuid('image_id').references(() => imageUploads.id),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('music_tracks_slug_key').on(t.slug),
    uniqueIndex('music_tracks_audio_id_key').on(t.audioId),
    ...yearRules('music_tracks', t),
  ],
);

const track = { column: 'track_id', ref: () => musicTracks.id };
export const musicTrackTranslations = translations(
  'music_track_translations',
  track,
  {
    title: text('title').notNull(),
    description: text('description'),
    /** The lyrics in this locale: the original, or a translation. */
    lyrics: text('lyrics'),
  },
);

export const musicTrackStyles = link('music_track_styles', track, {
  column: 'style_id',
  ref: () => styles.id,
});
export const musicTrackGenres = link('music_track_genres', track, {
  column: 'genre_id',
  ref: () => musicGenres.id,
});
export const musicTrackMoods = link('music_track_moods', track, {
  column: 'mood_id',
  ref: () => moods.id,
});
export const musicTrackKeywords = weightedKeywords(
  'music_track_keywords',
  track,
);

/** The languages the track is sung in; none for instrumental music. */
export const musicTrackLanguages = pgTable(
  'music_track_languages',
  {
    trackId: uuid('track_id')
      .notNull()
      .references(() => musicTracks.id, { onDelete: 'cascade' }),
    languageCode: text('language_code')
      .notNull()
      .references(() => languages.code),
  },
  (t) => [
    primaryKey({ columns: [t.trackId, t.languageCode] }),
    index('music_track_languages_language_code_idx').on(t.languageCode),
  ],
);

/** Who made it: composer, performers… */
export const musicTrackArtists = credits('music_track_artists', track);

export type MusicTrack = typeof musicTracks.$inferSelect;
