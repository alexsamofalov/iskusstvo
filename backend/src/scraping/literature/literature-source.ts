import type {
  ImageRef,
  Localized,
  PainterRef,
  SourceRecord,
  YearsRef,
} from '../scraped.js';
import type { WorksPage } from '../works/works-queue.js';

/** The kinds of works the catalog keeps: a poetry collection is a poem. */
export type LiteraryKind = 'novel' | 'poem';

/** A book file and its reuse terms (public domain only), like an image's. */
export type DocumentRef = ImageRef;

/** A language a work is written in: its ISO 639 code and its English name. */
export interface LanguageRef {
  code: string;
  name: string;
}

/** The work an edition is of: its Wikidata item when known, else the source's record. */
export interface ScrapedWork {
  record: SourceRecord;
  kind: LiteraryKind;
  titles: Localized;
  /** The language it was written in; unknown for some works without a Wikidata item. */
  language?: LanguageRef;
  /** When it was written or first published. */
  years?: YearsRef;
}

interface EditionBase {
  record: SourceRecord;
  work: ScrapedWork;
  /** Always "en" for now: the catalog takes English editions only. */
  languageCode: string;
  title: string;
  subtitle?: string;
}

/** An edition as a book: its file. */
export interface BookEdition extends EditionBase {
  document: DocumentRef;
  text?: never;
}

/** A short poem's text, kept as the poem's text in that language: no book, no file. */
export interface TextEdition extends EditionBase {
  text: string;
  document?: never;
}

/** One edition of a writer's novel or poem, in English, as a source gives it. */
export type ScrapedEdition = BookEdition | TextEdition;

/** A writer as literature sources see them: with the languages they wrote in. */
export interface WriterRef extends PainterRef {
  /** The languages they wrote in (artist_languages); empty when not recorded. */
  languages: LanguageRef[];
}

/**
 * The interface every literature scraper implements: a writer's editions a page at a time,
 * only public domain ones (the translator too) and as epub. Sources never write to the
 * database.
 */
export interface LiteratureSource {
  /** Stable name, stored in book_sources.source: gutenberg, wikisource. */
  readonly id: string;
  editionsBy(
    writer: WriterRef,
    cursor?: string,
  ): Promise<WorksPage<ScrapedEdition>>;
}

/** Multi-provider token: every registered literature source, in the order they are tried. */
export const LITERATURE_SOURCES = Symbol('LITERATURE_SOURCES');

/** The last year a translator may have died in for their translation to be public domain. */
export const LAST_TRANSLATOR_DEATH_YEAR = 1955;
