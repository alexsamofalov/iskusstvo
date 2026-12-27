import * as z from 'zod';
import { KEYWORD_WEIGHT } from '../db/schema/index.js';

/**
 * What an AI run may save, validated before anything is written: the MCP tools take these as
 * their input schemas, so the `.describe()` texts are what the model reads.
 */

const locale = z
  .string()
  .regex(/^[a-z]{2,3}$/, 'a catalog language code: en, ru…');
const year = z.number().int().min(-3000).max(2100);
const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** Texts by language: those of the item's "locales" list (ENRICH_LOCALES). */
const texts = (what: string, min: number, max: number) =>
  z
    .record(locale, z.string().trim().min(min).max(max))
    .describe(
      `${what}, by language code of the item's "locales" ({"en": "…"})`,
    );

/** A keyword in several languages: English is required, it is the keyword's identity. */
const keywordNames = z
  .record(locale, z.string().trim().min(1).max(80))
  .refine((n) => !!n.en, 'an English name ("en") is required')
  .describe(
    'The keyword in each language of "locales", English required: {"en": "sunflower"}',
  );

export const artistEnrichmentSchema = z.object({
  id: z.uuid().describe('The artist id from next_artist_to_enrich'),
  names: texts(
    'The artist’s name, only for languages it is missing in',
    1,
    200,
  ).optional(),
  biographies: texts(
    'Biography: 3–6 paragraphs on life, training, style, main works and influence',
    200,
    8000,
  ).optional(),
  birthYear: year.optional().describe('Only if the catalog has none'),
  deathYear: year.optional().describe('Only if the catalog has none'),
  styles: z
    .array(slug)
    .max(10)
    .optional()
    .describe(
      'Movements and styles, as slugs from the `vocabulary.styles` list',
    ),
  professions: z
    .array(slug)
    .max(10)
    .optional()
    .describe('Professions, as slugs from the `vocabulary.professions` list'),
  countries: z
    .array(z.string().regex(/^[A-Z]{2}$/))
    .max(5)
    .optional()
    .describe('Countries the artist belongs to, ISO 3166-1 alpha-2 (NL, FR)'),
  keywords: z
    .array(keywordNames)
    .max(30)
    .optional()
    .describe(
      'Themes, subjects, forms, techniques and ideas typical of the artist',
    ),
});
export type ArtistEnrichment = z.infer<typeof artistEnrichmentSchema>;

export const ENRICHMENT_KINDS = [
  'artist',
  'painting',
  'novel',
  'poem',
  'track',
] as const;
export type EnrichmentKind = (typeof ENRICHMENT_KINDS)[number];
/** The kinds that are works: they share one schema and one save. */
export type WorkKind = Exclude<EnrichmentKind, 'artist'>;

/** What a kind of work is called in the texts the model reads. */
const WORK_NOUN: Record<WorkKind, string> = {
  painting: 'painting',
  novel: 'novel',
  poem: 'poem',
  track: 'piece of music',
};

/** What a run may save for a work: a painting, a novel, a poem or a piece of music. */
export const workEnrichmentSchema = (kind: WorkKind) =>
  z.object({
    id: z.uuid().describe(`The ${kind} id from next_${kind}_to_enrich`),
    titles: texts(
      'The title, only for languages it is missing in',
      1,
      300,
    ).optional(),
    descriptions: texts(
      kind === 'painting'
        ? 'Description: what it shows, its composition, colours and technique, its meaning and history'
        : `Description of the ${WORK_NOUN[kind]}: what it is about, its form and style, its meaning and history`,
      150,
      6000,
    ).optional(),
    years: z
      .object({ from: year, to: year, circa: z.boolean().default(false) })
      .refine((y) => y.from <= y.to, 'from must not be after to')
      .optional()
      .describe(
        `When the ${WORK_NOUN[kind]} was made: only if the catalog has no years`,
      ),
    styles: z
      .array(slug)
      .max(5)
      .optional()
      .describe(
        'Movements and styles, as slugs from the `vocabulary.styles` list',
      ),
    moods: z
      .array(slug)
      .max(5)
      .optional()
      .describe('Moods it conveys, as slugs from the `vocabulary.moods` list'),
    keywords: z
      .array(
        z.object({
          names: keywordNames,
          weight: z
            .number()
            .int()
            .min(KEYWORD_WEIGHT.min)
            .max(KEYWORD_WEIGHT.max)
            .describe(
              `10: what the ${WORK_NOUN[kind]} is about; 5: clearly present; 1: a small detail`,
            ),
        }),
      )
      .max(40)
      .optional()
      .describe(
        kind === 'painting'
          ? 'Objects, people, places, themes, symbols, colours, techniques, the genre'
          : 'Themes, subjects, people, places, forms, techniques, the genre',
      ),
    removeKeywords: z
      .array(z.string().trim().min(1).max(80))
      .max(10)
      .optional()
      .describe(
        'English names of keywords you saved earlier for this item that are wrong: they are taken off. Keywords a source gave stay.',
      ),
  });
export type WorkEnrichment = z.infer<ReturnType<typeof workEnrichmentSchema>>;

export const paintingEnrichmentSchema = workEnrichmentSchema('painting');
export type PaintingEnrichment = WorkEnrichment;

export const skipSchema = z.object({
  kind: z.enum(ENRICHMENT_KINDS),
  id: z.uuid(),
  reason: z
    .string()
    .trim()
    .min(3)
    .max(500)
    .describe(
      'Why it can’t be enriched: "not a painting", "nothing reliable known", "not a poem"…',
    ),
});
export type SkipEnrichment = z.infer<typeof skipSchema>;
