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
import {
  LiteratureRepository,
  type LiteraryKind,
} from '../literature.repository.js';
import {
  badInput,
  checkLocale,
  LOCALE_ARG,
  pageArgs,
  toConnection,
} from './catalog.args.js';
import { CatalogLoaders } from './catalog.loaders.js';
import {
  toArtistModel,
  toBookEditionModel,
  toKeywordModel,
  toLanguageModel,
  toStyleModel,
  toWorkModel,
} from './catalog.mapper.js';
import { ArtistModel, Keyword, Language, StyleModel } from './catalog.model.js';
import { BookEditionModel } from './books.model.js';
import {
  LiteraryWorkFilter,
  LiteraryWorkModel,
  NovelConnection,
  NovelModel,
  PoemConnection,
  PoemModel,
} from './literature.model.js';

/**
 * The queries and fields novels and poems share; each subclass names its GraphQL type
 * (resolver inheritance: https://docs.nestjs.com/graphql/resolvers#class-inheritance).
 * The queries are named after the kind: `novel(slug)` / `novels(…)`, `poem` / `poems`.
 */
function LiteraryWorkResolver(
  kind: LiteraryKind,
  model: Type<LiteraryWorkModel>,
  connection: Type<unknown>,
) {
  @Resolver({ isAbstract: true })
  abstract class BaseLiteraryWorkResolver {
    constructor(
      readonly literature: LiteratureRepository,
      readonly loaders: CatalogLoaders,
    ) {}

    @Query(() => model, { name: kind, nullable: true })
    async findOne(
      @Args('slug') slug: string,
      @Args('locale', LOCALE_ARG) locale: string,
    ): Promise<LiteraryWorkModel | null> {
      const row = await this.literature.findBySlug(
        kind,
        slug,
        checkLocale(locale),
      );
      return row ? toWorkModel(row, locale) : null;
    }

    @Query(() => connection, { name: `${kind}s` })
    async findMany(
      @Args('first', { type: () => Int, defaultValue: 20 }) first: number,
      @Args('after', { type: () => String, nullable: true })
      after: string | null,
      @Args('filter', { type: () => LiteraryWorkFilter, nullable: true })
      filter: LiteraryWorkFilter | null,
      @Args('locale', LOCALE_ARG) locale: string,
    ) {
      const { yearFrom, yearTo } = filter ?? {};
      if (yearFrom != null && yearTo != null && yearFrom > yearTo)
        badInput('yearFrom must not be after yearTo');
      const page = await this.literature.list(kind, {
        first,
        after: pageArgs(first, after),
        filter: {
          artist: filter?.artist ?? undefined,
          style: filter?.style ?? undefined,
          keyword: filter?.keyword ?? undefined,
          language: filter?.language ?? undefined,
          yearFrom: yearFrom ?? undefined,
          yearTo: yearTo ?? undefined,
        },
        locale: checkLocale(locale),
      });
      return toConnection(
        page.items.map((row) => toWorkModel(row, locale)),
        page.hasNextPage,
      );
    }

    // Public: a class returned from a function can't have private members in its type.
    load(context: object, work: LiteraryWorkModel) {
      return this.loaders.for(context, work.locale);
    }

    @ResolveField(() => Language, {
      description: 'The language it was written in',
    })
    async originalLanguage(
      @Parent() work: LiteraryWorkModel,
      @Context() ctx: object,
    ): Promise<Language> {
      const row = await this.load(ctx, work).languages.load(work.languageCode);
      // The foreign key guarantees the row; the code stands in if it ever went missing.
      return row
        ? toLanguageModel(row, work.locale)
        : { code: work.languageCode, name: work.languageCode };
    }

    @ResolveField(() => [StyleModel])
    async styles(@Parent() work: LiteraryWorkModel, @Context() ctx: object) {
      const terms = await this.load(ctx, work).works[kind].styles.load(work.id);
      return terms.map((t) => toStyleModel(t, work.locale));
    }

    @ResolveField(() => [Keyword], { description: 'Heaviest first' })
    async keywords(@Parent() work: LiteraryWorkModel, @Context() ctx: object) {
      const terms = await this.load(ctx, work).works[kind].keywords.load(
        work.id,
      );
      return terms.map((t) => toKeywordModel(t, work.locale));
    }

    @ResolveField(() => [ArtistModel], {
      description: 'The authors, in credit order',
    })
    async artists(@Parent() work: LiteraryWorkModel, @Context() ctx: object) {
      const rows = await this.load(ctx, work).works[kind].artists.load(work.id);
      return rows.map((row) => toArtistModel(row, work.locale));
    }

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
      const rows = await this.load(ctx, work)
        .works[kind].editions(language ?? undefined)
        .load(work.id);
      return rows.map((row) =>
        toBookEditionModel(row, work.languageCode, work.locale),
      );
    }
  }
  return BaseLiteraryWorkResolver;
}

@Resolver(() => NovelModel)
export class NovelsResolver extends LiteraryWorkResolver(
  'novel',
  NovelModel,
  NovelConnection,
) {}

@Resolver(() => PoemModel)
export class PoemsResolver extends LiteraryWorkResolver(
  'poem',
  PoemModel,
  PoemConnection,
) {}
