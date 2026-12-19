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
import { ImageModel } from '../../images/graphql/image.model.js';
import { toImageModel } from '../../images/graphql/image.mapper.js';
import { PUBLIC_DISK } from '../../storage/storage.config.js';
import { BooksRepository } from '../books.repository.js';
import type { LiteraryKind } from '../literature.repository.js';
import {
  checkLocale,
  LOCALE_ARG,
  pageArgs,
  toConnection,
} from './catalog.args.js';
import { CatalogLoaders } from './catalog.loaders.js';
import {
  toArtistModel,
  toBookEntryModel,
  toBookModel,
  toLanguageModel,
  toWorkModel,
} from './catalog.mapper.js';
import { ArtistModel, Language } from './catalog.model.js';
import {
  BookConnection,
  BookEntryModel,
  BookFilter,
  BookModel,
} from './books.model.js';
import { NovelModel, PoemModel } from './literature.model.js';

@Resolver(() => BookModel)
export class BooksResolver {
  constructor(
    private readonly repo: BooksRepository,
    private readonly loaders: CatalogLoaders,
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
        artist: filter?.artist ?? undefined,
        novel: filter?.novel ?? undefined,
        poem: filter?.poem ?? undefined,
      },
    });
    return toConnection(
      page.items.map((row) => toBookModel(row, locale)),
      page.hasNextPage,
    );
  }

  private load(context: object, book: BookModel) {
    return this.loaders.for(context, book.locale);
  }

  @ResolveField(() => Language, { description: 'The one language of the book' })
  async language(
    @Parent() book: BookModel,
    @Context() ctx: object,
  ): Promise<Language> {
    const row = await this.load(ctx, book).languages.load(book.languageCode);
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
    const row = await this.load(ctx, book).documents.load(book.documentId);
    return row ? toDocumentModel(row, this.publicDisk) : null;
  }

  @ResolveField(() => ImageModel, { nullable: true })
  async cover(
    @Parent() book: BookModel,
    @Context() ctx: object,
  ): Promise<ImageModel | null> {
    if (!book.imageId) return null;
    const row = await this.load(ctx, book).images.load(book.imageId);
    return row ? toImageModel(row, this.publicDisk) : null;
  }

  @ResolveField(() => [ArtistModel], {
    description:
      'Translators, editors, illustrators, in credit order (the works credit their authors)',
  })
  async artists(@Parent() book: BookModel, @Context() ctx: object) {
    const rows = await this.load(ctx, book).bookArtists.load(book.id);
    return rows.map((row) => toArtistModel(row, book.locale));
  }

  @ResolveField(() => [BookEntryModel], {
    description: 'The novels and poems in the book, in order',
  })
  async contents(@Parent() book: BookModel, @Context() ctx: object) {
    const rows = await this.load(ctx, book).bookContents.load(book.id);
    return rows.map((row) =>
      toBookEntryModel(row, book.languageCode, book.locale),
    );
  }
}

@Resolver(() => BookEntryModel)
export class BookEntriesResolver {
  constructor(private readonly loaders: CatalogLoaders) {}

  private async work(entry: BookEntryModel, kind: LiteraryKind, ctx: object) {
    if (entry.kind !== kind) return null;
    const row = await this.loaders
      .for(ctx, entry.locale)
      .works[kind].byId.load(entry.workId);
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
