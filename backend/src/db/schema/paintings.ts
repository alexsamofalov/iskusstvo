import { pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, timestamps, yearColumns, yearRules, link } from './columns.js';
import { imageUploads } from './uploads.js';
import { moods, styles, translations, weightedKeywords } from './lookups.js';
import { credits } from './artists.js';

export const paintings = pgTable(
  'paintings',
  {
    id: id(),
    slug: text('slug').notNull(),
    ...yearColumns(),
    /** The one image of the painting; an image shows one painting. */
    imageId: uuid('image_id').references(() => imageUploads.id),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('paintings_slug_key').on(t.slug),
    uniqueIndex('paintings_image_id_key').on(t.imageId),
    ...yearRules('paintings', t),
  ],
);

const painting = { column: 'painting_id', ref: () => paintings.id };
export const paintingTranslations = translations(
  'painting_translations',
  painting,
  { name: text('name').notNull(), description: text('description') },
);

export const paintingStyles = link('painting_styles', painting, {
  column: 'style_id',
  ref: () => styles.id,
});

export const paintingMoods = link('painting_moods', painting, {
  column: 'mood_id',
  ref: () => moods.id,
});

export const paintingKeywords = weightedKeywords('painting_keywords', painting);

/** Who painted it: workshops and collaborations have several artists. */
export const paintingArtists = credits('painting_artists', painting);

export type Painting = typeof paintings.$inferSelect;
