import type {
  ImageRef,
  Localized,
  PainterRef,
  SourceRecord,
  YearsRef,
} from '../scraped.js';

/**
 * The mp3 of a recording and its reuse terms (public domain or CC0 only), like an image's:
 * the credit names the performers, the page is the source's page for the recording.
 */
export type AudioRef = ImageRef;

/** A set of recordings published together: an Internet Archive item. */
export interface ScrapedAlbum {
  record: SourceRecord;
  titles: Localized;
  /** When it was recorded or published. */
  years?: YearsRef;
  cover?: ImageRef;
}

/** One recording of a composer's music, as a source gives it. */
export interface ScrapedRecording {
  record: SourceRecord;
  /** The same recording, or the work it plays, in other sources (the work on Wikidata). */
  sameAs?: SourceRecord[];
  titles: Localized;
  audio: AudioRef;
  album?: ScrapedAlbum;
  /** Its place on the album, 1 first. */
  albumPosition?: number;
}

/** A composer another one could be taken for: same surname (the Bachs, the Strausses). */
export interface Namesake {
  artistId: string;
  names: Localized;
  /** Place on the composer list; the more famous wins a title that gives no first name. */
  rank: number | null;
}

/** A composer as recording sources see them: their place on the list and their namesakes. */
export interface ComposerRef extends PainterRef {
  rank?: number | null;
  namesakes?: Namesake[];
}

/** One page of a composer's recordings; `next` continues it (opaque to all but the source). */
export interface RecordingPage {
  items: ScrapedRecording[];
  next?: string;
}

/**
 * The interface every recording scraper implements: a composer's recordings a page at a time,
 * only those free to reuse (public domain or CC0) and available as mp3. Sources never write
 * to the database.
 */
export interface RecordingSource {
  /** Stable name, stored in music_track_sources.source: commons, archive. */
  readonly id: string;
  recordingsBy(composer: ComposerRef, cursor?: string): Promise<RecordingPage>;
}

/** Multi-provider token: every registered recording source, in the order they are tried. */
export const RECORDING_SOURCES = Symbol('RECORDING_SOURCES');
