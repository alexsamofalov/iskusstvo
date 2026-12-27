import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { DRIZZLE, type Database, type DbExecutor } from '../../db/db.module.js';
import {
  artistLanguages,
  bookNovels,
  bookPoems,
  books,
  bookSources,
  IMAGE_LICENSES,
  languages,
  novelArtists,
  novels,
  novelSources,
  novelTranslations,
  poemArtists,
  poems,
  poemSources,
  poemTexts,
  poemTranslations,
} from '../../db/schema/index.js';
import { DocumentService } from '../../documents/document.definition.js';
import { syncReadingMinutes } from '../../documents/reading-time.js';
import type { PainterRef, SourceRecord } from '../scraped.js';
import { candidateSlugs, slugify } from '../slug.js';
import type {
  BookEdition,
  LanguageRef,
  LiteraryKind,
  ScrapedEdition,
  ScrapedWork,
  TextEdition,
} from './literature-source.js';
import { titleKey } from './writer-works.js';

/** The tables of one kind of work: novels and poems have the same shape. */
const TABLES = {
  novel: {
    work: novels,
    translations: novelTranslations,
    artists: novelArtists,
    sources: novelSources,
    contents: bookNovels,
  },
  poem: {
    work: poems,
    translations: poemTranslations,
    artists: poemArtists,
    sources: poemSources,
    contents: bookPoems,
  },
} as const;
const tablesOf = (kind: LiteraryKind) => TABLES[kind] as typeof TABLES.novel;

export interface LiteratureIngestResult {
  /** Null for a poem's text, which has no book. */
  bookId: string | null;
  workId: string;
  created: boolean;
}

/**
 * Merges a scraped edition into the catalog; safe to repeat. The book is found again by its
 * source record, or by its file (the same epub from another record). The work is found by its
 * Wikidata id, by its source record, or by the writer's work of the same kind and title; a new
 * one gets its English title, the writer as its only credit, its original language (added to
 * the languages, not as a locale, when the catalog lacks it) and its years. The epub is queued
 * for import with its license; books keep no credits.
 */
@Injectable()
export class LiteratureIngestService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    @Inject(DocumentService) private readonly documents: DocumentService,
  ) {}

  async ingest(
    writer: PainterRef,
    edition: ScrapedEdition,
  ): Promise<LiteratureIngestResult> {
    return edition.text === undefined
      ? this.ingestBook(writer, edition)
      : this.ingestText(writer, edition);
  }

  /**
   * A poem's text: the poem (found as a book's work is), its text in the edition's language
   * (the first one kept) and the page as a source of the poem. No book, no file.
   */
  private async ingestText(
    writer: PainterRef,
    edition: TextEdition,
  ): Promise<LiteratureIngestResult> {
    if (edition.work.language) await this.ensureLanguage(edition.work.language);
    return this.db.transaction(async (tx) => {
      const work = { ...edition.work, kind: 'poem' as const };
      const workId = await this.ensureWork(tx, writer, work);
      const inserted = await tx
        .insert(poemTexts)
        .values({
          poemId: workId,
          languageCode: edition.languageCode,
          text: edition.text,
        })
        .onConflictDoNothing()
        .returning({ poemId: poemTexts.poemId });
      await tx
        .insert(poemSources)
        .values(sourceRow(workId, edition.record))
        .onConflictDoNothing();
      return { bookId: null, workId, created: inserted.length > 0 };
    });
  }

  private async ingestBook(
    writer: PainterRef,
    edition: BookEdition,
  ): Promise<LiteratureIngestResult> {
    const known = await this.bookBySource(edition.record);
    if (known) return { ...known, created: false };
    if (
      !(IMAGE_LICENSES as readonly string[]).includes(edition.document.license)
    )
      throw new Error(`Book license "${edition.document.license}" is not free`);
    if (edition.work.language) await this.ensureLanguage(edition.work.language);
    const { item: document } = await this.documents.enqueueImport(
      edition.document.url,
      {
        rights: {
          license: edition.document.license,
          credit: edition.document.credit,
          sourcePageUrl: edition.document.pageUrl,
        },
      },
    );

    return this.db.transaction(async (tx) => {
      const work = await this.settledKind(tx, edition.work);
      const workId = await this.ensureWork(tx, writer, work);
      const t = tablesOf(work.kind);
      const [sameFile] = await tx
        .select({ id: books.id })
        .from(books)
        .where(eq(books.documentId, document.id));
      const bookId =
        sameFile?.id ?? (await this.createBook(tx, edition, document.id));
      // A file imported before (another edition's, or a retry) is ready already: its import
      // won't run again to set the new book's reading time.
      if (!sameFile) await syncReadingMinutes(tx, { documentId: document.id });
      await tx
        .insert(t.contents)
        .values({ bookId, workId, position: 0 })
        .onConflictDoNothing();
      await tx
        .insert(bookSources)
        .values(sourceRow(bookId, edition.record))
        .onConflictDoNothing();
      return { bookId, workId, created: !sameFile };
    });
  }

  private async bookBySource(
    record: SourceRecord,
  ): Promise<{ bookId: string; workId: string } | undefined> {
    const [row] = await this.db
      .select({ bookId: bookSources.ownerId })
      .from(bookSources)
      .where(
        and(
          eq(bookSources.source, record.source),
          eq(bookSources.externalId, record.externalId),
        ),
      );
    if (!row) return undefined;
    const [content] = await Promise.all(
      [bookNovels, bookPoems].map((c) =>
        this.db
          .select({ workId: c.workId })
          .from(c)
          .where(eq(c.bookId, row.bookId)),
      ),
    ).then((lists) => lists.flat());
    return { bookId: row.bookId, workId: content?.workId ?? '' };
  }

  /**
   * Records the languages a writer wrote in (artist_languages), adding those the catalog
   * lacks; the catalog's writer-by-language filter reads them.
   */
  async saveLanguages(
    artistId: string,
    writes: readonly LanguageRef[],
  ): Promise<void> {
    const valid = writes.filter((l) => /^[a-z]{2,3}$/.test(l.code));
    if (!valid.length) return;
    for (const language of valid) await this.ensureLanguage(language);
    await this.db
      .insert(artistLanguages)
      .values(valid.map((l) => ({ artistId, languageCode: l.code })))
      .onConflictDoNothing();
  }

  /** A work's language the catalog lacks: added with its English name, not as a locale. */
  private async ensureLanguage(language: LanguageRef): Promise<void> {
    if (!/^[a-z]{2,3}$/.test(language.code)) return;
    await this.db
      .insert(languages)
      .values({
        code: language.code,
        names: { en: language.name || language.code },
      })
      .onConflictDoNothing();
  }

  /**
   * The work as the kind the catalog already files it under: a source that calls the Divine
   * Comedy a novel (as Wikidata does) gets the poem another source made.
   */
  private async settledKind(
    tx: DbExecutor,
    work: ScrapedWork,
  ): Promise<ScrapedWork> {
    if (work.record.source !== 'wikidata') return work;
    const other: LiteraryKind = work.kind === 'novel' ? 'poem' : 'novel';
    const t = tablesOf(other);
    const [filed] = await tx
      .select({ id: t.work.id })
      .from(t.work)
      .where(eq(t.work.wikidataId, work.record.externalId));
    return filed ? { ...work, kind: other } : work;
  }

  private async ensureWork(
    tx: DbExecutor,
    writer: PainterRef,
    work: ScrapedWork,
  ): Promise<string> {
    const t = tablesOf(work.kind);
    const found =
      (work.record.source === 'wikidata'
        ? (
            await tx
              .select({ id: t.work.id })
              .from(t.work)
              .where(eq(t.work.wikidataId, work.record.externalId))
          )[0]?.id
        : undefined) ??
      (
        await tx
          .select({ id: t.sources.ownerId })
          .from(t.sources)
          .where(
            and(
              eq(t.sources.source, work.record.source),
              eq(t.sources.externalId, work.record.externalId),
            ),
          )
      )[0]?.id ??
      (await this.writersWorkTitled(tx, writer, work));
    if (found) {
      await tx
        .insert(t.sources)
        .values(sourceRow(found, work.record))
        .onConflictDoNothing();
      return found;
    }

    const title =
      work.titles.en ?? Object.values(work.titles).find(Boolean) ?? 'untitled';
    const base =
      `${slugify(title, work.kind).slice(0, 60)}-${writer.slug}`.slice(0, 100);
    let id: string | undefined;
    for (const slug of candidateSlugs(base, work.record)) {
      const [row] = await tx
        .insert(t.work)
        .values({
          slug,
          languageCode: work.language?.code ?? 'en',
          yearFrom: work.years?.from ?? null,
          yearTo: work.years?.to ?? null,
          yearCirca: work.years?.circa ?? false,
          wikidataId:
            work.record.source === 'wikidata' ? work.record.externalId : null,
        })
        .onConflictDoNothing({ target: t.work.slug })
        .returning({ id: t.work.id });
      if ((id = row?.id)) break;
    }
    if (!id) throw new Error(`Work slug "${base}" is taken`);
    await tx
      .insert(t.translations)
      .values({ ownerId: id, locale: 'en', title });
    await tx
      .insert(t.artists)
      .values({ workId: id, artistId: writer.artistId, position: 0 })
      .onConflictDoNothing();
    await tx
      .insert(t.sources)
      .values(sourceRow(id, work.record))
      .onConflictDoNothing();
    return id;
  }

  /** The writer's work of this kind with the same English title, e.g. another translation's. */
  private async writersWorkTitled(
    tx: DbExecutor,
    writer: PainterRef,
    work: ScrapedWork,
  ): Promise<string | undefined> {
    const t = tablesOf(work.kind);
    const key = titleKey(work.titles.en ?? '');
    if (!key) return undefined;
    const credited = tx
      .select({ id: t.artists.workId })
      .from(t.artists)
      .where(eq(t.artists.artistId, writer.artistId));
    const rows = await tx
      .select({ id: t.translations.ownerId, title: t.translations.title })
      .from(t.translations)
      .where(
        and(
          eq(t.translations.locale, 'en'),
          inArray(t.translations.ownerId, credited),
        ),
      );
    return rows.find((r) => titleKey(r.title) === key)?.id;
  }

  private async createBook(
    tx: DbExecutor,
    edition: ScrapedEdition,
    documentId: string,
  ): Promise<string> {
    const base = slugify(edition.title, 'book').slice(0, 70);
    for (const slug of candidateSlugs(
      `${base}-${edition.record.source}-${edition.record.externalId}`,
      edition.record,
    )) {
      const [row] = await tx
        .insert(books)
        .values({
          slug: slug.slice(0, 120),
          languageCode: edition.languageCode,
          title: edition.title,
          subtitle: edition.subtitle ?? null,
          documentId,
        })
        .onConflictDoNothing({ target: books.slug })
        .returning({ id: books.id });
      if (row) return row.id;
    }
    throw new Error(`Book slug "${base}" is taken`);
  }
}

const sourceRow = (ownerId: string, r: SourceRecord) => ({
  ownerId,
  source: r.source,
  externalId: r.externalId,
  url: r.url ?? null,
});
