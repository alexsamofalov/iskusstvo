import type { Type } from '@nestjs/common';
import {
  Args,
  Context,
  Int,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { InjectDisk, type StorageDisk } from '@nestjs/storage';
import { toDocumentModel } from '../../documents/graphql/document.mapper.js';
import { DocumentModel } from '../../documents/graphql/document.model.js';
import { toImageModel } from '../../images/graphql/image.mapper.js';
import { ImageModel } from '../../images/graphql/image.model.js';
import { PUBLIC_DISK } from '../../storage/storage.config.js';
import { toWorkModel } from '../literature/literature.mapper.js';
import {
  LiteraryWorkModel,
  NovelModel,
  PoemModel,
} from '../literature/literature.model.js';
import { LiteratureLoaders } from '../literature/literature.loaders.js';
import type { LiteraryKind } from '../literature/literature.repository.js';
import { LookupsLoaders } from '../lookups/lookups.loaders.js';
import { SourceModel } from '../sources/source.model.js';
import { SourcesLoaders } from '../sources/sources.loaders.js';
import { MediaLoaders } from '../media/media.loaders.js';
import {
  checkLocale,
  LOCALE_ARG,
  pageArgs,
  toConnection,
} from '../shared/graphql/catalog.args.js';
import { toLanguageModel } from '../shared/graphql/common.mapper.js';
import { Language } from '../shared/graphql/common.model.js';
import {
  toBookEditionModel,
  toBookEntryModel,
  toBookModel,
} from './books.mapper.js';
import {
  BookConnection,
  BookEditionModel,
  BookEntryModel,
  BookFilter,
  BookModel,
} from './books.model.js';
import { BooksLoaders } from './books.loaders.js';
import { BooksRepository } from './books.repository.js';

@Resolver(() => BookModel)
export class BooksResolver {
  constructor(
    private readonly repo: BooksRepository,
    private readonly loaders: BooksLoaders,
    private readonly lookups: LookupsLoaders,
    private readonly media: MediaLoaders,
    private readonly sourceLoaders: SourcesLoaders,
    @InjectDisk(PUBLIC_DISK) private readonly publicDisk: StorageDisk,
  ) {}

  @Query(() => BookModel, { nullable: true })
  async book(
    @Args('slug') slug: string,
    @Args('locale', {
      ...LOCALE_ARG,
      description:
        'For the names of languages, artists and works; the book’s own texts are as printed',
    })
    locale: string,
  ): Promise<BookModel | null> {
    checkLocale(locale);
    const row = await this.repo.findBySlug(slug);
    return row ? toBookModel(row, locale) : null;
  }

  @Query(() => BookConnection)
  async books(
    @Args('first', { type: () => Int, defaultValue: 20 }) first: number,
    @Args('after', { type: () => String, nullable: true })
    after: string | null,
    @Args('filter', { type: () => BookFilter, nullable: true })
    filter: BookFilter | null,
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<BookConnection> {
    checkLocale(locale);
    const page = await this.repo.list({
      first,
      after: pageArgs(first, after),
      filter: {
        language: filter?.language ?? undefined,
        novel: filter?.novel ?? undefined,
        poem: filter?.poem ?? undefined,
      },
    });
    return toConnection(
      page.items.map((row) => toBookModel(row, locale)),
      page.hasNextPage,
    );
  }

  @ResolveField(() => Language, { description: 'The one language of the book' })
  async language(
    @Parent() book: BookModel,
    @Context() ctx: object,
  ): Promise<Language> {
    const row = await this.lookups
      .for(ctx, book.locale)
      .languages.load(book.languageCode);
    return row
      ? toLanguageModel(row, book.locale)
      : { code: book.languageCode, name: book.languageCode };
  }

  @ResolveField(() => DocumentModel, {
    nullable: true,
    description: 'The pdf or epub; null until one is linked',
  })
  async file(
    @Parent() book: BookModel,
    @Context() ctx: object,
  ): Promise<DocumentModel | null> {
    if (!book.documentId) return null;
    const row = await this.media
      .for(ctx, book.locale)
      .documents.load(book.documentId);
    return row ? toDocumentModel(row, this.publicDisk) : null;
  }

  @ResolveField(() => [SourceModel], {
    description: 'Where the edition and its file came from, by source',
  })
  async sources(
    @Parent() book: BookModel,
    @Context() ctx: object,
  ): Promise<SourceModel[]> {
    return this.sourceLoaders.for(ctx, book.locale).of('book').load(book.id);
  }

  @ResolveField(() => ImageModel, { nullable: true })
  async cover(
    @Parent() book: BookModel,
    @Context() ctx: object,
  ): Promise<ImageModel | null> {
    if (!book.imageId) return null;
    const row = await this.media
      .for(ctx, book.locale)
      .images.load(book.imageId);
    return row ? toImageModel(row, this.publicDisk) : null;
  }

  @ResolveField(() => [BookEntryModel], {
    description: 'The novels and poems in the book, in order',
  })
  async contents(@Parent() book: BookModel, @Context() ctx: object) {
    const rows = await this.loaders
      .for(ctx, book.locale)
      .contents.load(book.id);
    return rows.map((row) =>
      toBookEntryModel(row, book.languageCode, book.locale),
    );
  }
}

@Resolver(() => BookEntryModel)
export class BookEntriesResolver {
  constructor(private readonly literature: LiteratureLoaders) {}

  private async work(entry: BookEntryModel, kind: LiteraryKind, ctx: object) {
    if (entry.kind !== kind) return null;
    const row = await this.literature
      .for(ctx, entry.locale)
      .works(kind)
      .byId.load(entry.workId);
    return row ? toWorkModel(row, entry.locale) : null;
  }

  @ResolveField(() => NovelModel, { nullable: true })
  novel(@Parent() entry: BookEntryModel, @Context() ctx: object) {
    return this.work(entry, 'novel', ctx);
  }

  @ResolveField(() => PoemModel, { nullable: true })
  poem(@Parent() entry: BookEntryModel, @Context() ctx: object) {
    return this.work(entry, 'poem', ctx);
  }
}

/**
 * Adds `books(language)` to Novel and to Poem: the books feature knows works, not the other way
 * round. One subclass per GraphQL type, as with LiteraryWorkResolver.
 */
function WorkBooksResolver(kind: LiteraryKind, model: Type<LiteraryWorkModel>) {
  @Resolver(() => model, { isAbstract: true })
  abstract class BaseWorkBooksResolver {
    // Public: a class returned from a function can't have private members in its type.
    constructor(readonly loaders: BooksLoaders) {}

    @ResolveField(() => [BookEditionModel], {
      description:
        'The books that contain it, earliest first: originals and translations',
    })
    async books(
      @Parent() work: LiteraryWorkModel,
      @Context() ctx: object,
      @Args('language', {
        type: () => String,
        nullable: true,
        description: 'ISO 639-1 code: only books in this language',
      })
      language: string | null,
    ): Promise<BookEditionModel[]> {
      const rows = await this.loaders
        .for(ctx, work.locale)
        .editions(`${kind}:${language ?? ''}`)
        .load(work.id);
      return rows.map((row) =>
        toBookEditionModel(row, work.languageCode, work.locale),
      );
    }
  }
  return BaseWorkBooksResolver;
}

@Resolver(() => NovelModel)
export class NovelBooksResolver extends WorkBooksResolver(
  'novel',
  NovelModel,
) {}

@Resolver(() => PoemModel)
export class PoemBooksResolver extends WorkBooksResolver('poem', PoemModel) {}
