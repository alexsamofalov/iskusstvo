import { Args, Query, Resolver } from '@nestjs/graphql';
import { toWorkModel } from '../literature/literature.mapper.js';
import { LiteratureRepository } from '../literature/literature.repository.js';
import { toTrackModel } from '../music/music-track.mapper.js';
import { MusicRepository } from '../music/music.repository.js';
import { toPaintingModel } from '../paintings/painting.mapper.js';
import type { PaintingModel } from '../paintings/painting.model.js';
import { PaintingsRepository } from '../paintings/paintings.repository.js';
import {
  badInput,
  checkLocale,
  LOCALE_ARG,
} from '../shared/graphql/catalog.args.js';
import { toTermModel } from '../shared/graphql/common.mapper.js';
import { PairingModel, SalonModel } from './salon.model.js';
import { SalonRepository } from './salon.repository.js';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

@Resolver(() => SalonModel)
export class SalonResolver {
  constructor(
    private readonly picks: SalonRepository,
    private readonly paintings: PaintingsRepository,
    private readonly music: MusicRepository,
    private readonly literature: LiteratureRepository,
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
  ): Promise<SalonModel> {
    checkLocale(locale);
    const day = date ?? new Date().toISOString().slice(0, 10);
    if (!DAY_RE.test(day)) badInput('date must be YYYY-MM-DD');
    const picks = await this.picks.picks(day, mood ?? undefined);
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
