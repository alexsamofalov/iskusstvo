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
import { LookupsLoaders } from '../lookups/lookups.loaders.js';
import { toStyleModel } from '../lookups/style.mapper.js';
import { StyleModel } from '../lookups/style.model.js';
import {
  checkLocale,
  LOCALE_ARG,
  pageArgs,
  toConnection,
} from '../shared/graphql/catalog.args.js';
import {
  toLanguageModel,
  toTermModel,
} from '../shared/graphql/common.mapper.js';
import { Language, Term } from '../shared/graphql/common.model.js';
import type { TermLink } from '../shared/links.js';
import { toArtistModel } from './artist.mapper.js';
import { ArtistConnection, ArtistFilter, ArtistModel } from './artist.model.js';
import { ArtistsLoaders } from './artists.loaders.js';
import { ArtistsRepository } from './artists.repository.js';

/**
 * Artists and their own fields. The works of an artist (paintings, musicTracks, novels, poems)
 * are resolved by each work's feature, which adds its field to Artist.
 */
@Resolver(() => ArtistModel)
export class ArtistsResolver {
  constructor(
    private readonly repo: ArtistsRepository,
    private readonly loaders: ArtistsLoaders,
    private readonly lookups: LookupsLoaders,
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

  private terms(context: object, artist: ArtistModel, kind: TermLink) {
    return this.lookups.for(context, artist.locale).terms(kind).load(artist.id);
  }

  @ResolveField(() => [StyleModel])
  async styles(@Parent() artist: ArtistModel, @Context() ctx: object) {
    const terms = await this.terms(ctx, artist, 'artistStyles');
    return terms.map((t) => toStyleModel(t, artist.locale));
  }

  @ResolveField(() => [Term])
  async countries(@Parent() artist: ArtistModel, @Context() ctx: object) {
    const terms = await this.terms(ctx, artist, 'artistCountries');
    return terms.map((t) => toTermModel(t, artist.locale));
  }

  @ResolveField(() => [Term], {
    description: 'By name; weights belong to paintings',
  })
  async keywords(@Parent() artist: ArtistModel, @Context() ctx: object) {
    const terms = await this.terms(ctx, artist, 'artistKeywords');
    return terms.map((t) => toTermModel(t, artist.locale));
  }

  @ResolveField(() => [Term], {
    description: 'Painter, writer, sculptor…',
  })
  async professions(@Parent() artist: ArtistModel, @Context() ctx: object) {
    const terms = await this.terms(ctx, artist, 'artistProfessions');
    return terms.map((t) => toTermModel(t, artist.locale));
  }

  @ResolveField(() => [Language], {
    description: 'The languages a writer writes in',
  })
  async languages(
    @Parent() artist: ArtistModel,
    @Context() ctx: object,
  ): Promise<Language[]> {
    const langs = await this.loaders
      .for(ctx, artist.locale)
      .languages.load(artist.id);
    return langs.map((l) => toLanguageModel(l, artist.locale));
  }

  @ResolveField(() => [ImageModel], { description: 'In display order' })
  async images(
    @Parent() artist: ArtistModel,
    @Context() ctx: object,
  ): Promise<ImageModel[]> {
    const rows = await this.loaders
      .for(ctx, artist.locale)
      .images.load(artist.id);
    return rows.map((row) => toImageModel(row, this.publicDisk));
  }
}
