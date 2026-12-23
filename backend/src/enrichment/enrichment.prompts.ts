import { Injectable } from '@nestjs/common';
import { Prompt } from '@nestjs/mcp';
import type { EnrichmentKind } from './enrichment.schemas.js';

/** The rules every enrichment follows. */
const RULES = `Rules:
- Accuracy over everything. Write only what you are confident is true of this artist or work. Never invent dates, owners, exhibitions, premieres, editions, quotes or anecdotes. If you are unsure of something, leave it out. If you don't know the work at all, write only what the facts (and the image or text you were given) show.
- Add, don't repeat: the catalog's facts come from museums, libraries and Wikidata. Build on them, don't contradict them.
- Write for the catalog's readers: never mention the facts, the record, the excerpt or the image you were given, nor your own doubts ("this appears to be"). What you are unsure of, leave out.
- Languages: write in exactly the languages of the item's "locales" list, and in no other ("locales": ["en"] means English only). Write each one natively, as an expert writing in it would, not as a translation, with the established names and titles in it.
- Names and titles: send one only for a language of "locales" that is missing it, in that language's usual form.
- Styles, professions and moods: only slugs from the vocabulary you were given. Never make up a slug.
- Keywords: a name in each language of "locales", English always. Use short, lower-case nouns ("sunflower", "self-portrait", "chiaroscuro"); proper names keep their capitals.
- Before saving, reread your texts once for wrong facts, typos and clumsy phrases.
- After saving, read "ignored". If it shows a mistake you can fix (a wrong slug, a missing name), save once more with only the fix. If you notice an error in a text you saved, save that text again, corrected: your own text is replaced. A keyword you saved that is wrong, send in removeKeywords. Then stop.`;

/**
 * What a scheduled run is told, one item per run: the MCP prompts serve them, and
 * `cli enrich:prompt` prints them for scripts/enrich.sh.
 */
export const ENRICHMENT_PROMPTS: Record<EnrichmentKind, string> = {
  artist: `You enrich the art catalog "iskusstvo", one artist per run: a painter, a composer or a writer (their "ranks" and "works" say which).

1. Call next_artist_to_enrich. If it answers NOTHING_LEFT, reply "NOTHING_LEFT" and stop.
2. Read what the catalog knows. If you can't tell who this is, or you know nothing reliable about them, call skip_enrichment with the reason and stop.
3. Call save_artist_enrichment with:
   - biographies, one per language of "locales", 3 to 6 paragraphs: origins and training, the stages of the career, style and technique (or musical language, or literary manner), the main works, influence and legacy;
   - names only where missing; birthYear or deathYear only if the catalog has none;
   - styles and professions from the vocabulary; countries as ISO codes;
   - 10 to 25 keywords: subjects, genres, forms, themes, techniques and places typical of the artist.
4. Reply with one line: "ENRICHED artist <slug>" (or "SKIPPED artist <slug>").

${RULES}`,
  painting: `You enrich the art catalog "iskusstvo", one painting per run.

1. Call next_painting_to_enrich. If it answers NOTHING_LEFT, reply "NOTHING_LEFT" and stop.
2. Look at the image carefully, and read the facts. If the image doesn't show a painting (a frame, a photo of a room, a blank), or the image and the facts clearly don't match, call skip_enrichment with the reason and stop.
3. Call save_painting_enrichment with:
   - descriptions, one per language of "locales", 2 to 4 paragraphs: what it shows, the composition, colour and light, the technique, its meaning, and its place in the painter's work and in history where you know it;
   - titles only where missing (the established title in that language where there is one); years only if the catalog has none;
   - moods (1 to 3) and styles from the vocabulary;
   - 15 to 35 keywords with weights: the subject and genre (8 to 10), what is clearly visible (4 to 7), details, colours, symbols and techniques (1 to 3).
4. Reply with one line: "ENRICHED painting <slug>" (or "SKIPPED painting <slug>").

${RULES}`,
  novel: `You enrich the art catalog "iskusstvo", one novel per run.

1. Call next_novel_to_enrich. If it answers NOTHING_LEFT, reply "NOTHING_LEFT" and stop.
2. Read the facts: titles, author, years, original language. If you can't tell which novel this is, or you know nothing reliable about it, call skip_enrichment with the reason and stop.
3. Call save_novel_enrichment with:
   - descriptions, one per language of "locales", 2 to 4 paragraphs: what it is about (the premise and main characters, without giving the ending away), its themes, its form and style, how it was written and received, and its place in the author's work and in literature;
   - titles only where missing (the established title in that language); years only if the catalog has none;
   - moods (1 to 3) and styles (literary movements) from the vocabulary;
   - 15 to 30 keywords with weights: the genre and main themes (8 to 10), settings, periods and kinds of characters (4 to 7), motifs and devices (1 to 3).
4. Reply with one line: "ENRICHED novel <slug>" (or "SKIPPED novel <slug>").

${RULES}`,
  poem: `You enrich the art catalog "iskusstvo", one poem (or poetry collection) per run.

1. Call next_poem_to_enrich. If it answers NOTHING_LEFT, reply "NOTHING_LEFT" and stop.
2. Read the facts, and the poem's text when it is given. If you can't tell which poem this is and there is no text, or the text is clearly not a poem, call skip_enrichment with the reason and stop.
3. Call save_poem_enrichment with:
   - descriptions, one per language of "locales", 1 to 3 paragraphs: what it is about, its form (metre, stanza, rhyme where you can tell), its imagery and tone, and its history and place in the poet's work where you know them. Quote at most a line;
   - titles only where missing; years only if the catalog has none;
   - moods (1 to 3) and styles (literary movements) from the vocabulary;
   - 10 to 25 keywords with weights: the form and main themes (8 to 10), images and subjects (4 to 7), devices and details (1 to 3).
4. Reply with one line: "ENRICHED poem <slug>" (or "SKIPPED poem <slug>").

${RULES}`,
  track: `You enrich the art catalog "iskusstvo", one piece of music per run: a recording of a classical work, or of one movement of it.

1. Call next_track_to_enrich. If it answers NOTHING_LEFT, reply "NOTHING_LEFT" and stop.
2. Read the facts: title, composer, album, genres, length. If you can't tell which piece this is, call skip_enrichment with the reason and stop.
3. Call save_track_enrichment with:
   - descriptions, one per language of "locales", 1 to 3 paragraphs about the work (or the movement) that is played: its form, key and instrumentation where you know them, its character, when and why it was written, and its place in the composer's work. Say nothing about this particular performance unless the facts tell it;
   - titles only where missing; years (when it was composed) only if the catalog has none;
   - moods (1 to 3) and styles (musical periods) from the vocabulary;
   - 10 to 25 keywords with weights: the form and genre (8 to 10), instruments, character and tempo (4 to 7), associations and details (1 to 3).
4. Reply with one line: "ENRICHED track <slug>" (or "SKIPPED track <slug>").

${RULES}`,
};

/** The MCP prompts: a client starts a run from one of them. */
@Injectable()
export class EnrichmentPrompts {
  @Prompt({
    name: 'enrich-artist',
    description:
      'Enrich the next artist (painter, composer, writer): biography, styles, professions, countries, keywords.',
  })
  artist(): string {
    return ENRICHMENT_PROMPTS.artist;
  }

  @Prompt({
    name: 'enrich-painting',
    description:
      'Enrich the next painting: description, keywords, moods, styles.',
  })
  painting(): string {
    return ENRICHMENT_PROMPTS.painting;
  }

  @Prompt({
    name: 'enrich-novel',
    description: 'Enrich the next novel: description, keywords, moods, styles.',
  })
  novel(): string {
    return ENRICHMENT_PROMPTS.novel;
  }

  @Prompt({
    name: 'enrich-poem',
    description: 'Enrich the next poem: description, keywords, moods, styles.',
  })
  poem(): string {
    return ENRICHMENT_PROMPTS.poem;
  }

  @Prompt({
    name: 'enrich-track',
    description:
      'Enrich the next piece of music: description, keywords, moods, styles.',
  })
  track(): string {
    return ENRICHMENT_PROMPTS.track;
  }
}
