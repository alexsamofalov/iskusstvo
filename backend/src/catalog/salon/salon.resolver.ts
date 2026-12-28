import { Args, Int, Query, Resolver } from '@nestjs/graphql';
import { toArtistModel } from '../artists/artist.mapper.js';
import type { ArtistModel } from '../artists/artist.model.js';
import { ArtistsRepository } from '../artists/artists.repository.js';
import { toWorkModel } from '../literature/literature.mapper.js';
import { LiteratureRepository } from '../literature/literature.repository.js';
import { toTrackModel } from '../music/music-track.mapper.js';
import { MusicRepository } from '../music/music.repository.js';
import { toPaintingModel } from '../paintings/painting.mapper.js';
import { PaintingModel } from '../paintings/painting.model.js';
import { PaintingsRepository } from '../paintings/paintings.repository.js';
import {
  badInput,
  checkLocale,
  LOCALE_ARG,
} from '../shared/graphql/catalog.args.js';
import { toTermModel } from '../shared/graphql/common.mapper.js';
import {
  GalleryModel,
  ListeningModel,
  PairingModel,
  SalonModel,
  ShelfModel,
  SuggestionModel,
  SuggestionType,
} from './salon.model.js';
import { WorkKind } from '../works/works.model.js';
import {
  MAX_TEXT,
  ReadingLength,
  searchFilter,
  workFilter,
  type Facets,
} from './browse.js';
import type { Term } from '../shared/catalog.types.js';
import type { NovelModel, PoemModel } from '../literature/literature.model.js';
import type { MusicTrackModel } from '../music/music-track.model.js';
import { SalonRepository } from './salon.repository.js';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const COUNTRY_ARG = {
  type: () => String,
  nullable: true,
  description: 'Country slug: works whose lead artist is from it',
} as const;
const CENTURY_ARG = {
  type: () => Int,
  nullable: true,
  description: '19 for the 19th century, -5 for the 5th BCE',
} as const;

const ARTIST_ARG = {
  type: () => String,
  nullable: true,
  description: 'Artist slug: works they are credited on',
} as const;
const TEXT_ARG = {
  type: () => String,
  nullable: true,
  description: `Words a work's name or an artist's name starts a word with, accents aside (at most ${MAX_TEXT} characters)`,
} as const;

/** What `suggest` searches: a kind of work, as the API names it. */
const SUGGEST_KINDS = {
  [WorkKind.PAINTING]: 'painting',
  [WorkKind.TRACK]: 'track',
  [WorkKind.POEM]: 'poem',
  [WorkKind.NOVEL]: 'novel',
} as const;

const LENGTH_ARG = {
  type: () => ReadingLength,
  nullable: true,
  description: 'Novels as long to read as this',
} as const;

function toFacets(facets: Facets, locale: string) {
  return {
    countries: facets.countries.map((c: Term & { works: number }) => ({
      term: toTermModel(c, locale),
      works: c.works,
    })),
    centuries: facets.centuries,
  };
}

@Resolver(() => SalonModel)
export class SalonResolver {
  constructor(
    private readonly picks: SalonRepository,
    private readonly paintings: PaintingsRepository,
    private readonly music: MusicRepository,
    private readonly literature: LiteratureRepository,
    private readonly artists: ArtistsRepository,
  ) {}

  @Query(() => SalonModel, {
    description: "Today's picks: a painting, music, a poem, a novel and a set",
  })
  async salon(
    @Args('date', {
      type: () => String,
      nullable: true,
      description: 'YYYY-MM-DD; today (UTC) when left out',
    })
    date: string | null,
    @Args('mood', {
      type: () => String,
      nullable: true,
      description: 'Mood slug: every pick is in this mood',
    })
    mood: string | null,
    @Args('locale', LOCALE_ARG) locale: string,
    @Args('length', LENGTH_ARG) length?: ReadingLength | null,
  ): Promise<SalonModel> {
    checkLocale(locale);
    const day = date ?? new Date().toISOString().slice(0, 10);
    if (!DAY_RE.test(day)) badInput('date must be YYYY-MM-DD');
    const picks = await this.picks.picks(
      day,
      mood ?? undefined,
      length ?? undefined,
    );
    const dialogue = await Promise.all(
      picks.dialogue.map((s) => this.painting(s, locale)),
    );
    return {
      date: day,
      mood: picks.mood && toTermModel(picks.mood, locale),
      painting: await this.painting(picks.painting, locale),
      track: await this.track(picks.track, locale),
      poem: await this.work('poem', picks.poem, locale),
      novel: await this.work('novel', picks.novel, locale),
      dialogue: dialogue.filter((p): p is PaintingModel => p !== null),
      set: {
        painting: await this.painting(picks.set.painting, locale),
        track: await this.track(picks.set.track, locale),
        poem: await this.work('poem', picks.set.poem, locale),
      },
    };
  }

  @Query(() => PairingModel, {
    nullable: true,
    description:
      "Music and a poem that go with a painting, by a mood they share; null when there's no such painting",
  })
  async pairsWith(
    @Args('painting', { description: 'Painting slug' }) painting: string,
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<PairingModel | null> {
    checkLocale(locale);
    const pairing = await this.picks.pairsWith(painting);
    if (!pairing) return null;
    return {
      mood: pairing.mood && toTermModel(pairing.mood, locale),
      track: await this.track(pairing.track, locale),
      poem: await this.work('poem', pairing.poem, locale),
    };
  }

  @Query(() => ListeningModel, {
    description: 'Music to listen to, by mood, composer, country and century',
  })
  async listening(
    @Args('mood', {
      type: () => String,
      nullable: true,
      description: 'Mood slug',
    })
    mood: string | null,
    @Args('composer', {
      type: () => String,
      nullable: true,
      description: 'Artist slug: their pieces',
    })
    composer: string | null,
    @Args('first', { type: () => Int, defaultValue: 30 }) first: number,
    @Args('locale', LOCALE_ARG) locale: string,
    @Args('country', COUNTRY_ARG) country?: string | null,
    @Args('century', CENTURY_ARG) century?: number | null,
    @Args('q', TEXT_ARG) q?: string | null,
  ): Promise<ListeningModel> {
    checkLocale(locale);
    if (first < 1 || first > 100) badInput('first must be between 1 and 100');
    const room = await this.picks.listening(
      {
        ...workFilter(country, century),
        ...searchFilter(null, q),
        mood: mood ?? undefined,
        composer: composer ?? undefined,
      },
      first,
    );
    const composers = await Promise.all(
      room.composers.map(async (c) => ({
        artist: await this.artist(c.slug, locale),
        tracks: c.tracks,
      })),
    );
    const tracks = await Promise.all(
      room.tracks.map((s) => this.track(s, locale)),
    );
    return {
      ...toFacets(room, locale),
      artist: composer ? await this.artist(composer, locale) : null,
      composers: composers.filter(
        (c): c is { artist: ArtistModel; tracks: number } => c.artist !== null,
      ),
      moods: room.moods.map((m) => ({
        mood: toTermModel(m, locale),
        tracks: m.tracks,
      })),
      tracks: tracks.filter((t): t is MusicTrackModel => t !== null),
      total: room.total,
    };
  }

  @Query(() => GalleryModel, {
    description:
      'Paintings to browse, by mood, style, country and century, a page at a time',
  })
  async gallery(
    @Args('mood', {
      type: () => String,
      nullable: true,
      description: 'Mood slug',
    })
    mood: string | null,
    @Args('style', {
      type: () => String,
      nullable: true,
      description: 'Style slug',
    })
    style: string | null,
    @Args('first', { type: () => Int, defaultValue: 30 }) first: number,
    @Args('offset', {
      type: () => Int,
      defaultValue: 0,
      description: 'How many to skip: (page - 1) × first',
    })
    offset: number,
    @Args('locale', LOCALE_ARG) locale: string,
    @Args('country', COUNTRY_ARG) country?: string | null,
    @Args('century', CENTURY_ARG) century?: number | null,
    @Args('artist', ARTIST_ARG) artist?: string | null,
    @Args('q', TEXT_ARG) q?: string | null,
  ): Promise<GalleryModel> {
    checkLocale(locale);
    if (first < 1 || first > 100) badInput('first must be between 1 and 100');
    if (offset < 0 || offset > 100_000)
      badInput('offset must be between 0 and 100000');
    const day = new Date().toISOString().slice(0, 10);
    const room = await this.picks.gallery(
      {
        ...workFilter(country, century),
        ...searchFilter(artist, q),
        mood: mood ?? undefined,
        style: style ?? undefined,
      },
      first,
      offset,
      day,
    );
    const paintings = async (slugs: string[]) =>
      (await Promise.all(slugs.map((s) => this.painting(s, locale)))).filter(
        (p): p is PaintingModel => p !== null,
      );
    const terms = (rows: typeof room.moods) =>
      rows.map((r) => ({ term: toTermModel(r, locale), works: r.works }));
    return {
      ...toFacets(room, locale),
      artist: artist ? await this.artist(artist, locale) : null,
      featured: await paintings(room.featured),
      paintings: await paintings(room.paintings),
      total: room.total,
      moods: terms(room.moods),
      styles: terms(room.styles),
    };
  }

  @Query(() => [SuggestionModel], {
    description:
      'What a search box suggests as one types: artists of the kind first (best known first), then works, `first` in all',
  })
  async suggest(
    @Args('kind', { type: () => WorkKind }) kind: WorkKind,
    @Args('q', { type: () => String }) q: string,
    @Args('first', { type: () => Int, defaultValue: 10 }) first: number,
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<SuggestionModel[]> {
    checkLocale(locale);
    const of = SUGGEST_KINDS[kind as keyof typeof SUGGEST_KINDS];
    if (!of) badInput('Suggestions are of paintings, tracks, poems or novels');
    if (first < 1 || first > 20) badInput('first must be between 1 and 20');
    const { text } = searchFilter(null, q);
    if (!text) return [];
    const found = await this.picks.suggest(of, text, first, locale);
    return found.map((s) =>
      s.type === 'artist'
        ? {
            type: SuggestionType.ARTIST,
            slug: s.slug,
            name: s.name,
            birthYear: s.birthYear,
            deathYear: s.deathYear,
            works: s.works,
            artistName: null,
            year: null,
          }
        : {
            type: SuggestionType.WORK,
            slug: s.slug,
            name: s.name,
            birthYear: null,
            deathYear: null,
            works: null,
            artistName: s.artistName,
            year: s.year,
          },
    );
  }

  @Query(() => ShelfModel, {
    description:
      'Novels to read or poems, by mood, country and century, a page at a time',
  })
  async shelf(
    @Args('kind', {
      type: () => WorkKind,
      description: 'NOVEL or POEM',
    })
    kind: WorkKind,
    @Args('mood', {
      type: () => String,
      nullable: true,
      description: 'Mood slug',
    })
    mood: string | null,
    @Args('first', { type: () => Int, defaultValue: 24 }) first: number,
    @Args('offset', { type: () => Int, defaultValue: 0 }) offset: number,
    @Args('locale', LOCALE_ARG) locale: string,
    @Args('country', COUNTRY_ARG) country: string | null,
    @Args('century', CENTURY_ARG) century: number | null,
    @Args('length', LENGTH_ARG) length?: ReadingLength | null,
    @Args('artist', ARTIST_ARG) artist?: string | null,
    @Args('q', TEXT_ARG) q?: string | null,
  ): Promise<ShelfModel> {
    checkLocale(locale);
    if (kind !== WorkKind.NOVEL && kind !== WorkKind.POEM)
      badInput('A shelf holds novels or poems');
    if (first < 1 || first > 100) badInput('first must be between 1 and 100');
    if (offset < 0 || offset > 100_000)
      badInput('offset must be between 0 and 100000');
    const filter = {
      ...workFilter(country, century, length),
      ...searchFilter(artist, q),
    };
    const shelf = await this.picks.shelf(
      kind === WorkKind.NOVEL ? 'novel' : 'poem',
      { ...filter, mood: mood ?? undefined },
      first,
      offset,
    );
    const works = await Promise.all(
      shelf.works.map((s) =>
        this.work(kind === WorkKind.NOVEL ? 'novel' : 'poem', s, locale),
      ),
    );
    const found = works.filter((w): w is NovelModel | PoemModel => w !== null);
    return {
      ...toFacets(shelf, locale),
      artist: artist ? await this.artist(artist, locale) : null,
      moods: shelf.moods.map((m) => ({
        term: toTermModel(m, locale),
        works: m.works,
      })),
      novels: kind === WorkKind.NOVEL ? (found as NovelModel[]) : [],
      poems: kind === WorkKind.POEM ? (found as PoemModel[]) : [],
      total: shelf.total,
      lengths: shelf.lengths,
    };
  }

  @Query(() => PaintingModel, {
    nullable: true,
    description:
      'A painting to look at while a piece plays, in a mood they share',
  })
  async paintingFor(
    @Args('track', { description: 'Track slug' }) track: string,
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<PaintingModel | null> {
    checkLocale(locale);
    return this.painting(await this.picks.paintingFor(track), locale);
  }

  private async artist(slug: string, locale: string) {
    const row = await this.artists.findArtistBySlug(slug, locale);
    return row ? toArtistModel(row, locale) : null;
  }

  private async painting(slug: string | undefined, locale: string) {
    if (slug === undefined) return null;
    const row = await this.paintings.findPaintingBySlug(slug, locale);
    return row ? toPaintingModel(row, locale) : null;
  }

  private async track(slug: string | undefined, locale: string) {
    if (slug === undefined) return null;
    const row = await this.music.findTrackBySlug(slug, locale);
    return row ? toTrackModel(row, locale) : null;
  }

  private async work(
    kind: 'novel' | 'poem',
    slug: string | undefined,
    locale: string,
  ) {
    if (slug === undefined) return null;
    const row = await this.literature.findBySlug(kind, slug, locale);
    return row ? toWorkModel(row, locale) : null;
  }
}
