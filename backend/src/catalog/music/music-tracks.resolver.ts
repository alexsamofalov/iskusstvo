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
  toLanguageModel,
  toTermModel,
} from '../shared/graphql/common.mapper.js';
import { Keyword, Language, Term } from '../shared/graphql/common.model.js';
import { MOODS } from '../shared/links.js';
import { toAlbumModel, toTrackModel } from './music-track.mapper.js';
import {
  MusicAlbumConnection,
  MusicAlbumModel,
  MusicTrackConnection,
  MusicTrackFilter,
  MusicTrackModel,
} from './music-track.model.js';
import { MusicLoaders } from './music.loaders.js';
import { MusicRepository } from './music.repository.js';

@Resolver(() => MusicTrackModel)
export class MusicTracksResolver {
  constructor(
    private readonly music: MusicRepository,
    private readonly loaders: MusicLoaders,
    private readonly lookups: LookupsLoaders,
    private readonly artistLoaders: ArtistsLoaders,
    private readonly media: MediaLoaders,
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
    const years = checkYears(filter);
    const page = await this.music.listTracks({
      first,
      after: pageArgs(first, after),
      filter: {
        artist: filter?.artist ?? undefined,
        album: filter?.album ?? undefined,
        style: filter?.style ?? undefined,
        genre: filter?.genre ?? undefined,
        keyword: filter?.keyword ?? undefined,
        mood: filter?.mood ?? undefined,
        language: filter?.language ?? undefined,
        ...years,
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

  @ResolveField(() => [StyleModel])
  async styles(@Parent() track: MusicTrackModel, @Context() ctx: object) {
    const terms = await this.lookups
      .for(ctx, track.locale)
      .terms('musicTrackStyles')
      .load(track.id);
    return terms.map((t) => toStyleModel(t, track.locale));
  }

  @ResolveField(() => [Term], { description: 'Music genres, by name' })
  async genres(@Parent() track: MusicTrackModel, @Context() ctx: object) {
    const terms = await this.lookups
      .for(ctx, track.locale)
      .terms('musicTrackGenres')
      .load(track.id);
    return terms.map((t) => toTermModel(t, track.locale));
  }

  @ResolveField(() => [Keyword], { description: 'Heaviest first' })
  async keywords(@Parent() track: MusicTrackModel, @Context() ctx: object) {
    const terms = await this.lookups
      .for(ctx, track.locale)
      .keywords('musicTrack')
      .load(track.id);
    return terms.map((t) => toKeywordModel(t, track.locale));
  }

  @ResolveField(() => [Term], {
    description: 'The moods it conveys, by English name',
  })
  async moods(@Parent() track: MusicTrackModel, @Context() ctx: object) {
    const terms = await this.lookups
      .for(ctx, track.locale)
      .terms(MOODS.musicTrack)
      .load(track.id);
    return terms.map((t) => toTermModel(t, track.locale));
  }

  @ResolveField(() => [Language], {
    description: 'The languages it is sung in; empty for instrumental music',
  })
  async languages(@Parent() track: MusicTrackModel, @Context() ctx: object) {
    const rows = await this.loaders
      .for(ctx, track.locale)
      .languages.load(track.id);
    return rows.map((l) => toLanguageModel(l, track.locale));
  }

  @ResolveField(() => [ArtistModel], { description: 'In credit order' })
  async artists(@Parent() track: MusicTrackModel, @Context() ctx: object) {
    const rows = await this.artistLoaders
      .for(ctx, track.locale)
      .byWork('musicTrack')
      .load(track.id);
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
    const row = await this.media
      .for(ctx, track.locale)
      .audios.load(track.audioId);
    return row ? toAudioModel(row, this.publicDisk) : null;
  }

  @ResolveField(() => ImageModel, { nullable: true, description: 'Cover art' })
  async cover(
    @Parent() track: MusicTrackModel,
    @Context() ctx: object,
  ): Promise<ImageModel | null> {
    if (!track.imageId) return null;
    const row = await this.media
      .for(ctx, track.locale)
      .images.load(track.imageId);
    return row ? toImageModel(row, this.publicDisk) : null;
  }

  @ResolveField(() => MusicAlbumModel, {
    nullable: true,
    description: 'The album it is on; see position',
  })
  async album(
    @Parent() track: MusicTrackModel,
    @Context() ctx: object,
  ): Promise<MusicAlbumModel | null> {
    if (!track.albumId) return null;
    const row = await this.loaders
      .for(ctx, track.locale)
      .albums.load(track.albumId);
    return row ? toAlbumModel(row, track.locale) : null;
  }
}

@Resolver(() => MusicAlbumModel)
export class MusicAlbumsResolver {
  constructor(
    private readonly music: MusicRepository,
    private readonly loaders: MusicLoaders,
    private readonly media: MediaLoaders,
    @InjectDisk(PUBLIC_DISK) private readonly publicDisk: StorageDisk,
  ) {}

  @Query(() => MusicAlbumModel, { nullable: true })
  async musicAlbum(
    @Args('slug') slug: string,
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<MusicAlbumModel | null> {
    const row = await this.music.findAlbumBySlug(slug, checkLocale(locale));
    return row ? toAlbumModel(row, locale) : null;
  }

  @Query(() => MusicAlbumConnection)
  async musicAlbums(
    @Args('first', { type: () => Int, defaultValue: 20 }) first: number,
    @Args('after', { type: () => String, nullable: true })
    after: string | null,
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<MusicAlbumConnection> {
    const page = await this.music.listAlbums({
      first,
      after: pageArgs(first, after),
      locale: checkLocale(locale),
    });
    return toConnection(
      page.items.map((row) => toAlbumModel(row, locale)),
      page.hasNextPage,
    );
  }

  @ResolveField(() => [MusicTrackModel], { description: 'In album order' })
  async tracks(@Parent() album: MusicAlbumModel, @Context() ctx: object) {
    const rows = await this.loaders
      .for(ctx, album.locale)
      .byAlbum.load(album.id);
    return rows.map((row) => toTrackModel(row, album.locale));
  }

  @ResolveField(() => ImageModel, { nullable: true, description: 'Cover art' })
  async cover(
    @Parent() album: MusicAlbumModel,
    @Context() ctx: object,
  ): Promise<ImageModel | null> {
    if (!album.imageId) return null;
    const row = await this.media
      .for(ctx, album.locale)
      .images.load(album.imageId);
    return row ? toImageModel(row, this.publicDisk) : null;
  }
}

/** Adds Artist.musicTracks. */
@Resolver(() => ArtistModel)
export class ArtistMusicTracksResolver {
  constructor(private readonly loaders: MusicLoaders) {}

  @ResolveField(() => [MusicTrackModel], {
    description: 'Earliest first, undated last',
  })
  async musicTracks(@Parent() artist: ArtistModel, @Context() ctx: object) {
    const rows = await this.loaders
      .for(ctx, artist.locale)
      .byArtist.load(artist.id);
    return rows.map((row) => toTrackModel(row, artist.locale));
  }
}
