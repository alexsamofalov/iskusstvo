import {
  artistSources,
  bookSources,
  novelSources,
  paintingSources,
  poemSources,
  artistCountries,
  artistKeywords,
  artistProfessions,
  artistStyles,
  artTypes,
  countries,
  keywords,
  moods,
  musicGenres,
  musicTrackArtists,
  musicTrackGenres,
  musicTrackKeywords,
  musicTrackMoods,
  musicTrackStyles,
  novelArtists,
  novelKeywords,
  novelMoods,
  novelStyles,
  paintingArtists,
  paintingKeywords,
  paintingMoods,
  paintingStyles,
  poemArtists,
  poemKeywords,
  poemMoods,
  poemStyles,
  professions,
  styleArtTypes,
  styles,
} from '../../db/schema/index.js';

/**
 * The link tables of the catalog, keyed by kind. Tables of one map share their columns (they are
 * made by the same schema helper), so each lookup function returns them as the first one's
 * type: TypeScript can't call query methods on a union of tables.
 */

/** The lookups linked to artists, works and styles, by name (the keys of GraphQL fields). */
const TERM_LINKS = {
  artistStyles: { link: artistStyles, lookup: styles },
  artistCountries: { link: artistCountries, lookup: countries },
  artistKeywords: { link: artistKeywords, lookup: keywords },
  artistProfessions: { link: artistProfessions, lookup: professions },
  paintingStyles: { link: paintingStyles, lookup: styles },
  paintingKeywords: { link: paintingKeywords, lookup: keywords },
  musicTrackStyles: { link: musicTrackStyles, lookup: styles },
  musicTrackGenres: { link: musicTrackGenres, lookup: musicGenres },
  novelStyles: { link: novelStyles, lookup: styles },
  poemStyles: { link: poemStyles, lookup: styles },
  styleArtTypes: { link: styleArtTypes, lookup: artTypes },
  paintingMoods: { link: paintingMoods, lookup: moods },
  musicTrackMoods: { link: musicTrackMoods, lookup: moods },
  novelMoods: { link: novelMoods, lookup: moods },
  poemMoods: { link: poemMoods, lookup: moods },
} as const;
export type TermLink = keyof typeof TERM_LINKS;

export function termLink(kind: TermLink) {
  return TERM_LINKS[kind] as (typeof TERM_LINKS)['artistStyles'];
}

/** The kinds of work: each has credits (who made it), weighted keywords and moods. */
export type WorkKind = 'painting' | 'musicTrack' | 'novel' | 'poem';

const CREDITS = {
  painting: paintingArtists,
  musicTrack: musicTrackArtists,
  novel: novelArtists,
  poem: poemArtists,
} as const satisfies Record<WorkKind, unknown>;

/** Who made each work of a kind (`credits()` in the schema). */
export function creditsOf(kind: WorkKind) {
  return CREDITS[kind] as typeof paintingArtists;
}

const KEYWORDS = {
  painting: paintingKeywords,
  musicTrack: musicTrackKeywords,
  novel: novelKeywords,
  poem: poemKeywords,
} as const satisfies Record<WorkKind, unknown>;

/** The weighted keywords of each work of a kind (`weightedKeywords()` in the schema). */
export function keywordsOf(kind: WorkKind) {
  return KEYWORDS[kind] as typeof paintingKeywords;
}

/** The mood link of each kind of work: one mood filter and one moods field for all of them. */
export const MOODS = {
  painting: 'paintingMoods',
  musicTrack: 'musicTrackMoods',
  novel: 'novelMoods',
  poem: 'poemMoods',
} as const satisfies Record<WorkKind, TermLink>;

/** What keeps a list of sources: where its data came from (`sources()` in the schema). */
export type SourceOwner = 'artist' | 'painting' | 'novel' | 'poem' | 'book';

const SOURCES = {
  artist: artistSources,
  painting: paintingSources,
  novel: novelSources,
  poem: poemSources,
  book: bookSources,
} as const satisfies Record<SourceOwner, unknown>;

export function sourcesOf(owner: SourceOwner) {
  return SOURCES[owner] as typeof artistSources;
}
