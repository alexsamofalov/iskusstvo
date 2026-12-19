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
  checkLocale,
  LOCALE_ARG,
  pageArgs,
  toConnection,
} from './catalog.args.js';
import { CatalogLoaders } from './catalog.loaders.js';
import {
  toArtistModel,
  toBookModel,
  toLanguageModel,
  toPaintingModel,
  toStyleModel,
  toTermModel,
  toTrackModel,
  toWorkModel,
} from './catalog.mapper.js';
import {
  ArtistConnection,
  ArtistFilter,
  ArtistModel,
  Language,
  MusicTrackModel,
  PaintingModel,
  StyleModel,
  Term,
} from './catalog.model.js';
import { BookModel } from './books.model.js';
import { NovelModel, PoemModel } from './literature.model.js';

@Resolver(() => ArtistModel)
export class ArtistsResolver {
  constructor(
    private readonly repo: CatalogRepository,
    private readonly loaders: CatalogLoaders,
    @InjectDisk(PUBLIC_DISK) private readonly publicDisk: StorageDisk,
  ) {}

  @Query(() => ArtistModel, { nullable: true })
  async artist(
    @Args('slug') slug: string,
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<ArtistModel | null> {
    const row = await this.repo.findArtistBySlug(slug, checkLocale(locale));
    return row ? toArtistModel(row, locale) : null;
  }

  @Query(() => ArtistConnection)
  async artists(
    @Args('first', { type: () => Int, defaultValue: 20 }) first: number,
    @Args('after', { type: () => String, nullable: true })
    after: string | null,
    @Args('filter', { type: () => ArtistFilter, nullable: true })
    filter: ArtistFilter | null,
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<ArtistConnection> {
    const page = await this.repo.listArtists({
      first,
      after: pageArgs(first, after),
      filter: {
        style: filter?.style ?? undefined,
        profession: filter?.profession ?? undefined,
        country: filter?.country ?? undefined,
        keyword: filter?.keyword ?? undefined,
        language: filter?.language ?? undefined,
      },
      locale: checkLocale(locale),
    });
    return toConnection(
      page.items.map((row) => toArtistModel(row, locale)),
      page.hasNextPage,
    );
  }

  private load(context: object, artist: ArtistModel) {
    return this.loaders.for(context, artist.locale);
  }

  @ResolveField(() => [StyleModel])
  async styles(@Parent() artist: ArtistModel, @Context() ctx: object) {
    const terms = await this.load(ctx, artist).artistStyles.load(artist.id);
    return terms.map((t) => toStyleModel(t, artist.locale));
  }

  @ResolveField(() => [Term])
  async countries(@Parent() artist: ArtistModel, @Context() ctx: object) {
    const terms = await this.load(ctx, artist).artistCountries.load(artist.id);
    return terms.map((t) => toTermModel(t, artist.locale));
  }

  @ResolveField(() => [Term], {
    description: 'By name; weights belong to paintings',
  })
  async keywords(@Parent() artist: ArtistModel, @Context() ctx: object) {
    const terms = await this.load(ctx, artist).artistKeywords.load(artist.id);
    return terms.map((t) => toTermModel(t, artist.locale));
  }

  @ResolveField(() => [Term], {
    description: 'Painter, writer, sculptor…',
  })
  async professions(@Parent() artist: ArtistModel, @Context() ctx: object) {
    const terms = await this.load(ctx, artist).artistProfessions.load(
      artist.id,
    );
    return terms.map((t) => toTermModel(t, artist.locale));
  }

  @ResolveField(() => [Language], {
    description: 'The languages a writer writes in',
  })
  async languages(
    @Parent() artist: ArtistModel,
    @Context() ctx: object,
  ): Promise<Language[]> {
    const langs = await this.load(ctx, artist).artistLanguages.load(artist.id);
    return langs.map((l) => toLanguageModel(l, artist.locale));
  }

  @ResolveField(() => [ImageModel], { description: 'In display order' })
  async images(
    @Parent() artist: ArtistModel,
    @Context() ctx: object,
  ): Promise<ImageModel[]> {
    const rows = await this.load(ctx, artist).artistImages.load(artist.id);
    return rows.map((row) => toImageModel(row, this.publicDisk));
  }

  @ResolveField(() => [PaintingModel], {
    description: 'Earliest first, undated last',
  })
  async paintings(
    @Parent() artist: ArtistModel,
    @Context() ctx: object,
  ): Promise<PaintingModel[]> {
    const rows = await this.load(ctx, artist).artistPaintings.load(artist.id);
    return rows.map((row) => toPaintingModel(row, artist.locale));
  }

  @ResolveField(() => [MusicTrackModel], {
    description: 'Earliest first, undated last',
  })
  async musicTracks(@Parent() artist: ArtistModel, @Context() ctx: object) {
    const rows = await this.load(ctx, artist).artistTracks.load(artist.id);
    return rows.map((row) => toTrackModel(row, artist.locale));
  }

  @ResolveField(() => [NovelModel], {
    description: 'Novels they wrote, earliest first, undated last',
  })
  async novels(@Parent() artist: ArtistModel, @Context() ctx: object) {
    const rows = await this.load(ctx, artist).works.novel.byArtist.load(
      artist.id,
    );
    return rows.map((row) => toWorkModel(row, artist.locale));
  }

  @ResolveField(() => [PoemModel], {
    description: 'Poems they wrote, earliest first, undated last',
  })
  async poems(@Parent() artist: ArtistModel, @Context() ctx: object) {
    const rows = await this.load(ctx, artist).works.poem.byArtist.load(
      artist.id,
    );
    return rows.map((row) => toWorkModel(row, artist.locale));
  }

  @ResolveField(() => [BookModel], {
    description:
      'Books they are credited on (translated, edited, illustrated), earliest first',
  })
  async books(@Parent() artist: ArtistModel, @Context() ctx: object) {
    const rows = await this.load(ctx, artist).artistBooks.load(artist.id);
    return rows.map((row) => toBookModel(row, artist.locale));
  }
}
