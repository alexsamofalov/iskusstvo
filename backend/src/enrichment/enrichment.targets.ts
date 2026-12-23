import {
  artists,
  artistSources,
  artistTranslations,
  enrichments,
  musicTrackArtists,
  musicTrackKeywords,
  musicTrackMoods,
  musicTracks,
  musicTrackSources,
  musicTrackStyles,
  musicTrackTranslations,
  novelArtists,
  novelKeywords,
  novelMoods,
  novels,
  novelSources,
  novelStyles,
  novelTranslations,
  paintingArtists,
  paintingKeywords,
  paintingMoods,
  paintings,
  paintingSources,
  paintingStyles,
  paintingTranslations,
  poemArtists,
  poemKeywords,
  poemMoods,
  poems,
  poemSources,
  poemStyles,
  poemTranslations,
} from '../db/schema/index.js';
import type { EnrichmentKind, WorkKind } from './enrichment.schemas.js';

/**
 * The tables behind each kind of item. The kinds share one shape (an owner table with the
 * enrichment columns, translations, sources), so one piece of code serves them all through this
 * map; the types are those of one kind, the others having the same columns.
 */
export interface TextTables {
  /** The owner table, with the enrichment columns. */
  table: typeof paintings;
  translations: typeof paintingTranslations;
  /** The translation's name column: a name or a title. */
  nameColumn: 'name' | 'title';
  /** The long text's column. */
  textColumn: 'biography' | 'description';
  /** How a save calls them: names / biographies, titles / descriptions. */
  nameKey: 'names' | 'titles';
  textKey: 'biographies' | 'descriptions';
  sources: typeof paintingSources;
  /** The column of `enrichments` that points at the owner. */
  enrichmentOwner: typeof enrichments.paintingId;
}

export interface WorkTables extends TextTables {
  credits: typeof paintingArtists;
  styles: typeof paintingStyles;
  moods: typeof paintingMoods;
  keywords: typeof paintingKeywords;
  /** The artists' rank that orders the works: their painters', composers' or writers' rank. */
  rank: 'top_rank' | 'composer_rank' | 'writer_rank';
}

const works = {
  painting: {
    table: paintings,
    translations: paintingTranslations,
    nameColumn: 'name',
    textColumn: 'description',
    nameKey: 'titles',
    textKey: 'descriptions',
    sources: paintingSources,
    enrichmentOwner: enrichments.paintingId,
    credits: paintingArtists,
    styles: paintingStyles,
    moods: paintingMoods,
    keywords: paintingKeywords,
    rank: 'top_rank',
  },
  novel: {
    table: novels,
    translations: novelTranslations,
    nameColumn: 'title',
    textColumn: 'description',
    nameKey: 'titles',
    textKey: 'descriptions',
    sources: novelSources,
    enrichmentOwner: enrichments.novelId,
    credits: novelArtists,
    styles: novelStyles,
    moods: novelMoods,
    keywords: novelKeywords,
    rank: 'writer_rank',
  },
  poem: {
    table: poems,
    translations: poemTranslations,
    nameColumn: 'title',
    textColumn: 'description',
    nameKey: 'titles',
    textKey: 'descriptions',
    sources: poemSources,
    enrichmentOwner: enrichments.poemId,
    credits: poemArtists,
    styles: poemStyles,
    moods: poemMoods,
    keywords: poemKeywords,
    rank: 'writer_rank',
  },
  track: {
    table: musicTracks,
    translations: musicTrackTranslations,
    nameColumn: 'title',
    textColumn: 'description',
    nameKey: 'titles',
    textKey: 'descriptions',
    sources: musicTrackSources,
    enrichmentOwner: enrichments.trackId,
    credits: musicTrackArtists,
    styles: musicTrackStyles,
    moods: musicTrackMoods,
    keywords: musicTrackKeywords,
    rank: 'composer_rank',
  },
} as const;

const artist = {
  table: artists,
  translations: artistTranslations,
  nameColumn: 'name',
  textColumn: 'biography',
  nameKey: 'names',
  textKey: 'biographies',
  sources: artistSources,
  enrichmentOwner: enrichments.artistId,
} as const;

/** The tables of a kind of work. */
export const workTables = (kind: WorkKind): WorkTables =>
  works[kind] as unknown as WorkTables;

/** The tables of any kind: an artist's or a work's. */
export const textTables = (kind: EnrichmentKind): TextTables =>
  (kind === 'artist' ? artist : works[kind]) as unknown as TextTables;
