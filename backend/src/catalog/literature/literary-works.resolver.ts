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
import { toImageModel } from '../../images/graphql/image.mapper.js';
import { ImageModel } from '../../images/graphql/image.model.js';
import { PUBLIC_DISK } from '../../storage/storage.config.js';
import { MediaLoaders } from '../media/media.loaders.js';
import { toArtistModel } from '../artists/artist.mapper.js';
import { ArtistModel } from '../artists/artist.model.js';
import { ArtistsLoaders } from '../artists/artists.loaders.js';
import { LookupsLoaders } from '../lookups/lookups.loaders.js';
import { SourceModel } from '../sources/source.model.js';
import { SourcesLoaders } from '../sources/sources.loaders.js';
import { toStyleModel } from '../lookups/style.mapper.js';
import { StyleModel } from '../lookups/style.model.js';
import {
  checkLocale,
  checkYears,
  LOCALE_ARG,
  pageArgs,
  toConnection,
} from '../shared/graphql/catalog.args.js';
import {
  toKeywordModel,
  toLanguageModel,
  toTermModel,
} from '../shared/graphql/common.mapper.js';
import { Keyword, Language, Term } from '../shared/graphql/common.model.js';
import { MOODS } from '../shared/links.js';
import { toWorkModel } from './literature.mapper.js';
import {
  LiteraryWorkFilter,
  LiteraryWorkModel,
  NovelConnection,
  NovelModel,
  PoemConnection,
  PoemModel,
} from './literature.model.js';
import { LiteratureLoaders } from './literature.loaders.js';
import {
  LiteratureRepository,
  worksOf,
  type LiteraryKind,
} from './literature.repository.js';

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
      readonly lookups: LookupsLoaders,
      readonly artistLoaders: ArtistsLoaders,
      readonly sourceLoaders: SourcesLoaders,
      readonly media: MediaLoaders,
      @InjectDisk(PUBLIC_DISK) readonly publicDisk: StorageDisk,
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
      const years = checkYears(filter);
      const page = await this.literature.list(kind, {
        first,
        after: pageArgs(first, after),
        filter: {
          artist: filter?.artist ?? undefined,
          style: filter?.style ?? undefined,
          keyword: filter?.keyword ?? undefined,
          mood: filter?.mood ?? undefined,
          language: filter?.language ?? undefined,
          ...years,
        },
        locale: checkLocale(locale),
      });
      return toConnection(
        page.items.map((row) => toWorkModel(row, locale)),
        page.hasNextPage,
      );
    }

    @ResolveField(() => Language, {
      description: 'The language it was written in',
    })
    async originalLanguage(
      @Parent() work: LiteraryWorkModel,
      @Context() ctx: object,
    ): Promise<Language> {
      const row = await this.lookups
        .for(ctx, work.locale)
        .languages.load(work.languageCode);
      // The foreign key guarantees the row; the code stands in if it ever went missing.
      return row
        ? toLanguageModel(row, work.locale)
        : { code: work.languageCode, name: work.languageCode };
    }

    @ResolveField(() => [StyleModel])
    async styles(@Parent() work: LiteraryWorkModel, @Context() ctx: object) {
      const terms = await this.lookups
        .for(ctx, work.locale)
        .terms(worksOf(kind).styles)
        .load(work.id);
      return terms.map((t) => toStyleModel(t, work.locale));
    }

    @ResolveField(() => [Keyword], { description: 'Heaviest first' })
    async keywords(@Parent() work: LiteraryWorkModel, @Context() ctx: object) {
      const terms = await this.lookups
        .for(ctx, work.locale)
        .keywords(kind)
        .load(work.id);
      return terms.map((t) => toKeywordModel(t, work.locale));
    }

    @ResolveField(() => [Term], {
      description: 'The moods it conveys, by English name',
    })
    async moods(@Parent() work: LiteraryWorkModel, @Context() ctx: object) {
      const terms = await this.lookups
        .for(ctx, work.locale)
        .terms(MOODS[kind])
        .load(work.id);
      return terms.map((t) => toTermModel(t, work.locale));
    }

    @ResolveField(() => [ArtistModel], {
      description: 'The authors, in credit order',
    })
    async artists(@Parent() work: LiteraryWorkModel, @Context() ctx: object) {
      const rows = await this.artistLoaders
        .for(ctx, work.locale)
        .byWork(kind)
        .load(work.id);
      return rows.map((row) => toArtistModel(row, work.locale));
    }

    @ResolveField(() => [SourceModel], {
      description: 'Where its data came from, by source',
    })
    async sources(
      @Parent() work: LiteraryWorkModel,
      @Context() ctx: object,
    ): Promise<SourceModel[]> {
      return this.sourceLoaders.for(ctx, work.locale).of(kind).load(work.id);
    }

    @ResolveField(() => ImageModel, {
      nullable: true,
      description:
        "A picture of the work: a first edition's title page, an illustration",
    })
    async image(
      @Parent() work: LiteraryWorkModel,
      @Context() ctx: object,
    ): Promise<ImageModel | null> {
      if (!work.imageId) return null;
      const row = await this.media
        .for(ctx, work.locale)
        .images.load(work.imageId);
      return row ? toImageModel(row, this.publicDisk) : null;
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

/** Adds Artist.novels and Artist.poems. */
@Resolver(() => ArtistModel)
export class ArtistWorksResolver {
  constructor(private readonly loaders: LiteratureLoaders) {}

  private async works(kind: LiteraryKind, artist: ArtistModel, ctx: object) {
    const rows = await this.loaders
      .for(ctx, artist.locale)
      .works(kind)
      .byArtist.load(artist.id);
    return rows.map((row) => toWorkModel(row, artist.locale));
  }

  @ResolveField(() => [NovelModel], {
    description: 'Novels they wrote, earliest first, undated last',
  })
  novels(@Parent() artist: ArtistModel, @Context() ctx: object) {
    return this.works('novel', artist, ctx);
  }

  @ResolveField(() => [PoemModel], {
    description: 'Poems they wrote, earliest first, undated last',
  })
  poems(@Parent() artist: ArtistModel, @Context() ctx: object) {
    return this.works('poem', artist, ctx);
  }
}
