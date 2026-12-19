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
import { ImageModel } from '../../images/graphql/image.model.js';
import { toImageModel } from '../../images/graphql/image.mapper.js';
import { PUBLIC_DISK } from '../../storage/storage.config.js';
import { CatalogRepository } from '../catalog.repository.js';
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
  toKeywordModel,
  toPaintingModel,
  toStyleModel,
} from './catalog.mapper.js';
import {
  ArtistModel,
  Keyword,
  PaintingConnection,
  PaintingFilter,
  PaintingModel,
  StyleModel,
} from './catalog.model.js';

@Resolver(() => PaintingModel)
export class PaintingsResolver {
  constructor(
    private readonly repo: CatalogRepository,
    private readonly loaders: CatalogLoaders,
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
    const { yearFrom, yearTo } = filter ?? {};
    if (yearFrom != null && yearTo != null && yearFrom > yearTo)
      badInput('yearFrom must not be after yearTo');
    const page = await this.repo.listPaintings({
      first,
      after: pageArgs(first, after),
      filter: {
        artist: filter?.artist ?? undefined,
        style: filter?.style ?? undefined,
        keyword: filter?.keyword ?? undefined,
        yearFrom: yearFrom ?? undefined,
        yearTo: yearTo ?? undefined,
      },
      locale: checkLocale(locale),
    });
    return toConnection(
      page.items.map((row) => toPaintingModel(row, locale)),
      page.hasNextPage,
    );
  }

  private load(context: object, painting: PaintingModel) {
    return this.loaders.for(context, painting.locale);
  }

  @ResolveField(() => [StyleModel])
  async styles(@Parent() painting: PaintingModel, @Context() ctx: object) {
    const terms = await this.load(ctx, painting).paintingStyles.load(
      painting.id,
    );
    return terms.map((t) => toStyleModel(t, painting.locale));
  }

  @ResolveField(() => [Keyword], { description: 'Heaviest first' })
  async keywords(@Parent() painting: PaintingModel, @Context() ctx: object) {
    const terms = await this.load(ctx, painting).paintingKeywords.load(
      painting.id,
    );
    return terms.map((t) => toKeywordModel(t, painting.locale));
  }

  @ResolveField(() => [ArtistModel], {
    description: 'In credit order; empty for anonymous works',
  })
  async artists(
    @Parent() painting: PaintingModel,
    @Context() ctx: object,
  ): Promise<ArtistModel[]> {
    const rows = await this.load(ctx, painting).paintingArtists.load(
      painting.id,
    );
    return rows.map((row) => toArtistModel(row, painting.locale));
  }

  @ResolveField(() => ImageModel, { nullable: true })
  async image(
    @Parent() painting: PaintingModel,
    @Context() ctx: object,
  ): Promise<ImageModel | null> {
    if (!painting.imageId) return null;
    const row = await this.load(ctx, painting).images.load(painting.imageId);
    return row ? toImageModel(row, this.publicDisk) : null;
  }
}
