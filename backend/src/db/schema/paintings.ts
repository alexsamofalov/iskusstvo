import { sql } from 'drizzle-orm';
import {
  check,
  doublePrecision,
  index,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  enrichmentColumns,
  id,
  timestamps,
  yearColumns,
  yearRules,
  link,
  sources,
  wikidataId,
  wikidataRules,
} from './columns.js';
import { imageUploads } from './uploads.js';
import {
  moods,
  museums,
  styles,
  translations,
  weightedKeywords,
} from './lookups.js';
import { credits } from './artists.js';

export const paintings = pgTable(
  'paintings',
  {
    id: id(),
    slug: text('slug').notNull(),
    ...yearColumns(),
    /** The one image of the painting; an image shows one painting. */
    imageId: uuid('image_id').references(() => imageUploads.id),
    /** Unframed size in centimetres; null when unknown. */
    widthCm: doublePrecision('width_cm'),
    heightCm: doublePrecision('height_cm'),
    /** Where it is kept, and its number there ("29.100.5"). */
    museumId: uuid('museum_id').references(() => museums.id),
    inventoryNumber: text('inventory_number'),
    wikidataId: wikidataId(),
    ...enrichmentColumns(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('paintings_slug_key').on(t.slug),
    uniqueIndex('paintings_image_id_key').on(t.imageId),
    ...yearRules('paintings', t),
    ...wikidataRules('paintings', t.wikidataId),
    index('paintings_museum_id_idx').on(t.museumId),
    check(
      'paintings_size_check',
      sql`(${t.widthCm} IS NULL OR ${t.widthCm} > 0) AND (${t.heightCm} IS NULL OR ${t.heightCm} > 0)`,
    ),
  ],
);

const painting = { column: 'painting_id', ref: () => paintings.id };
export const paintingTranslations = translations(
  'painting_translations',
  painting,
  {
    name: text('name').notNull(),
    description: text('description'),
    /** What it is made of: "Oil on canvas", "Холст, масло". */
    medium: text('medium'),
  },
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

/** Where a painting's data came from: a Wikidata item, a Met object, an AIC artwork… */
export const paintingSources = sources('painting_sources', painting);

export type Painting = typeof paintings.$inferSelect;
