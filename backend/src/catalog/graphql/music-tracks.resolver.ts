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
import { toAudioModel } from '../../audio/graphql/audio.mapper.js';
import { AudioModel } from '../../audio/graphql/audio.model.js';
import { ImageModel } from '../../images/graphql/image.model.js';
import { toImageModel } from '../../images/graphql/image.mapper.js';
import { PUBLIC_DISK } from '../../storage/storage.config.js';
import { MusicRepository } from '../music.repository.js';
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
  toLanguageModel,
  toStyleModel,
  toTermModel,
  toTrackModel,
} from './catalog.mapper.js';
import {
  ArtistModel,
  Keyword,
  Language,
  MusicTrackConnection,
  MusicTrackFilter,
  MusicTrackModel,
  StyleModel,
  Term,
} from './catalog.model.js';

@Resolver(() => MusicTrackModel)
export class MusicTracksResolver {
  constructor(
    private readonly music: MusicRepository,
    private readonly loaders: CatalogLoaders,
    @InjectDisk(PUBLIC_DISK) private readonly publicDisk: StorageDisk,
  ) {}

  @Query(() => MusicTrackModel, { nullable: true })
  async musicTrack(
    @Args('slug') slug: string,
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<MusicTrackModel | null> {
    const row = await this.music.findTrackBySlug(slug, checkLocale(locale));
    return row ? toTrackModel(row, locale) : null;
  }

  @Query(() => MusicTrackConnection)
  async musicTracks(
    @Args('first', { type: () => Int, defaultValue: 20 }) first: number,
    @Args('after', { type: () => String, nullable: true })
    after: string | null,
    @Args('filter', { type: () => MusicTrackFilter, nullable: true })
    filter: MusicTrackFilter | null,
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<MusicTrackConnection> {
    const { yearFrom, yearTo } = filter ?? {};
    if (yearFrom != null && yearTo != null && yearFrom > yearTo)
      badInput('yearFrom must not be after yearTo');
    const page = await this.music.listTracks({
      first,
      after: pageArgs(first, after),
      filter: {
        artist: filter?.artist ?? undefined,
        style: filter?.style ?? undefined,
        genre: filter?.genre ?? undefined,
        keyword: filter?.keyword ?? undefined,
        language: filter?.language ?? undefined,
        yearFrom: yearFrom ?? undefined,
        yearTo: yearTo ?? undefined,
      },
      locale: checkLocale(locale),
    });
    return toConnection(
      page.items.map((row) => toTrackModel(row, locale)),
      page.hasNextPage,
    );
  }

  @Query(() => [Term], { description: 'Music genres by English name' })
  async musicGenres(
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<Term[]> {
    checkLocale(locale);
    const rows = await this.music.listMusicGenres();
    return rows.map((row) => toTermModel(row, locale));
  }

  private load(context: object, track: MusicTrackModel) {
    return this.loaders.for(context, track.locale);
  }

  @ResolveField(() => [StyleModel])
  async styles(@Parent() track: MusicTrackModel, @Context() ctx: object) {
    const terms = await this.load(ctx, track).trackStyles.load(track.id);
    return terms.map((t) => toStyleModel(t, track.locale));
  }

  @ResolveField(() => [Term], { description: 'Music genres, by name' })
  async genres(@Parent() track: MusicTrackModel, @Context() ctx: object) {
    const terms = await this.load(ctx, track).trackGenres.load(track.id);
    return terms.map((t) => toTermModel(t, track.locale));
  }

  @ResolveField(() => [Keyword], { description: 'Heaviest first' })
  async keywords(@Parent() track: MusicTrackModel, @Context() ctx: object) {
    const terms = await this.load(ctx, track).trackKeywords.load(track.id);
    return terms.map((t) => toKeywordModel(t, track.locale));
  }

  @ResolveField(() => [Language], {
    description: 'The languages it is sung in; empty for instrumental music',
  })
  async languages(@Parent() track: MusicTrackModel, @Context() ctx: object) {
    const rows = await this.load(ctx, track).trackLanguages.load(track.id);
    return rows.map((l) => toLanguageModel(l, track.locale));
  }

  @ResolveField(() => [ArtistModel], { description: 'In credit order' })
  async artists(@Parent() track: MusicTrackModel, @Context() ctx: object) {
    const rows = await this.load(ctx, track).trackArtists.load(track.id);
    return rows.map((row) => toArtistModel(row, track.locale));
  }

  @ResolveField(() => AudioModel, {
    nullable: true,
    description: 'The mp3; null until one is linked',
  })
  async audio(
    @Parent() track: MusicTrackModel,
    @Context() ctx: object,
  ): Promise<AudioModel | null> {
    if (!track.audioId) return null;
    const row = await this.load(ctx, track).audios.load(track.audioId);
    return row ? toAudioModel(row, this.publicDisk) : null;
  }

  @ResolveField(() => ImageModel, { nullable: true, description: 'Cover art' })
  async cover(
    @Parent() track: MusicTrackModel,
    @Context() ctx: object,
  ): Promise<ImageModel | null> {
    if (!track.imageId) return null;
    const row = await this.load(ctx, track).images.load(track.imageId);
    return row ? toImageModel(row, this.publicDisk) : null;
  }
}
