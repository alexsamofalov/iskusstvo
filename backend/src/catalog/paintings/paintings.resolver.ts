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
import { toArtistModel } from '../artists/artist.mapper.js';
import { ArtistModel } from '../artists/artist.model.js';
import { ArtistsLoaders } from '../artists/artists.loaders.js';
import { LookupsLoaders } from '../lookups/lookups.loaders.js';
import { toStyleModel } from '../lookups/style.mapper.js';
import { StyleModel } from '../lookups/style.model.js';
import { MediaLoaders } from '../media/media.loaders.js';
import {
  checkLocale,
  checkYears,
  LOCALE_ARG,
  pageArgs,
  toConnection,
} from '../shared/graphql/catalog.args.js';
import {
  toKeywordModel,
  toTermModel,
} from '../shared/graphql/common.mapper.js';
import { Keyword, Term } from '../shared/graphql/common.model.js';
import { MOODS } from '../shared/links.js';
import { toPaintingModel } from './painting.mapper.js';
import {
  PaintingConnection,
  PaintingFilter,
  PaintingModel,
} from './painting.model.js';
import { PaintingsLoaders } from './paintings.loaders.js';
import { PaintingsRepository } from './paintings.repository.js';
import { toMuseumModel } from '../lookups/museum.mapper.js';
import { MuseumModel } from '../lookups/museum.model.js';
import { SourceModel } from '../sources/source.model.js';
import { SourcesLoaders } from '../sources/sources.loaders.js';

@Resolver(() => PaintingModel)
export class PaintingsResolver {
  constructor(
    private readonly repo: PaintingsRepository,
    private readonly lookups: LookupsLoaders,
    private readonly artistLoaders: ArtistsLoaders,
    private readonly media: MediaLoaders,
    private readonly sourceLoaders: SourcesLoaders,
    @InjectDisk(PUBLIC_DISK) private readonly publicDisk: StorageDisk,
  ) {}

  @Query(() => PaintingModel, { nullable: true })
  async painting(
    @Args('slug') slug: string,
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<PaintingModel | null> {
    const row = await this.repo.findPaintingBySlug(slug, checkLocale(locale));
    return row ? toPaintingModel(row, locale) : null;
  }

  @Query(() => PaintingConnection)
  async paintings(
    @Args('first', { type: () => Int, defaultValue: 20 }) first: number,
    @Args('after', { type: () => String, nullable: true })
    after: string | null,
    @Args('filter', { type: () => PaintingFilter, nullable: true })
    filter: PaintingFilter | null,
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<PaintingConnection> {
    const years = checkYears(filter);
    const page = await this.repo.listPaintings({
      first,
      after: pageArgs(first, after),
      filter: {
        artist: filter?.artist ?? undefined,
        style: filter?.style ?? undefined,
        keyword: filter?.keyword ?? undefined,
        mood: filter?.mood ?? undefined,
        museum: filter?.museum ?? undefined,
        ...years,
      },
      locale: checkLocale(locale),
    });
    return toConnection(
      page.items.map((row) => toPaintingModel(row, locale)),
      page.hasNextPage,
    );
  }

  @ResolveField(() => [StyleModel])
  async styles(@Parent() painting: PaintingModel, @Context() ctx: object) {
    const terms = await this.lookups
      .for(ctx, painting.locale)
      .terms('paintingStyles')
      .load(painting.id);
    return terms.map((t) => toStyleModel(t, painting.locale));
  }

  @ResolveField(() => [Keyword], { description: 'Heaviest first' })
  async keywords(@Parent() painting: PaintingModel, @Context() ctx: object) {
    const terms = await this.lookups
      .for(ctx, painting.locale)
      .keywords('painting')
      .load(painting.id);
    return terms.map((t) => toKeywordModel(t, painting.locale));
  }

  @ResolveField(() => [Term], {
    description: 'The moods it conveys, by English name',
  })
  async moods(@Parent() painting: PaintingModel, @Context() ctx: object) {
    const terms = await this.lookups
      .for(ctx, painting.locale)
      .terms(MOODS.painting)
      .load(painting.id);
    return terms.map((t) => toTermModel(t, painting.locale));
  }

  @ResolveField(() => [ArtistModel], {
    description: 'In credit order; empty for anonymous works',
  })
  async artists(
    @Parent() painting: PaintingModel,
    @Context() ctx: object,
  ): Promise<ArtistModel[]> {
    const rows = await this.artistLoaders
      .for(ctx, painting.locale)
      .byWork('painting')
      .load(painting.id);
    return rows.map((row) => toArtistModel(row, painting.locale));
  }

  @ResolveField(() => MuseumModel, {
    nullable: true,
    description: 'Where it is kept',
  })
  async museum(
    @Parent() painting: PaintingModel,
    @Context() ctx: object,
  ): Promise<MuseumModel | null> {
    if (!painting.museumId) return null;
    const row = await this.lookups
      .for(ctx, painting.locale)
      .museums.load(painting.museumId);
    return row ? toMuseumModel(row, painting.locale) : null;
  }

  @ResolveField(() => [SourceModel], {
    description: 'Where its data came from, by source',
  })
  async sources(
    @Parent() painting: PaintingModel,
    @Context() ctx: object,
  ): Promise<SourceModel[]> {
    return this.sourceLoaders
      .for(ctx, painting.locale)
      .of('painting')
      .load(painting.id);
  }

  @ResolveField(() => ImageModel, { nullable: true })
  async image(
    @Parent() painting: PaintingModel,
    @Context() ctx: object,
  ): Promise<ImageModel | null> {
    if (!painting.imageId) return null;
    const row = await this.media
      .for(ctx, painting.locale)
      .images.load(painting.imageId);
    return row ? toImageModel(row, this.publicDisk) : null;
  }
}

/** Adds Artist.paintings: the paintings feature knows artists, not the other way round. */
@Resolver(() => ArtistModel)
export class ArtistPaintingsResolver {
  constructor(private readonly loaders: PaintingsLoaders) {}

  @ResolveField(() => [PaintingModel], {
    description: 'Earliest first, undated last',
  })
  async paintings(
    @Parent() artist: ArtistModel,
    @Context() ctx: object,
  ): Promise<PaintingModel[]> {
    const rows = await this.loaders
      .for(ctx, artist.locale)
      .byArtist.load(artist.id);
    return rows.map((row) => toPaintingModel(row, artist.locale));
  }
}
