import { Args, Query, Resolver } from '@nestjs/graphql';
import { checkLocale, LOCALE_ARG } from '../shared/graphql/catalog.args.js';
import { toTermModel } from '../shared/graphql/common.mapper.js';
import { Term } from '../shared/graphql/common.model.js';
import { LookupsRepository } from './lookups.repository.js';

/**
 * Moods, shared by every kind of work. To see everything with one mood, filter each list by it
 * in one request: `paintings(filter: { mood: "calm" })`, `musicTracks(…)`, `novels(…)`, `poems(…)`.
 */
@Resolver()
export class MoodsResolver {
  constructor(private readonly repo: LookupsRepository) {}

  @Query(() => [Term], {
    description:
      'Moods (calm, joyful…) by English name; filter paintings, music tracks, novels and poems by one',
  })
  async moods(@Args('locale', LOCALE_ARG) locale: string): Promise<Term[]> {
    checkLocale(locale);
    const rows = await this.repo.listMoods();
    return rows.map((row) => toTermModel(row, locale));
  }
}
