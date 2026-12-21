import { Args, Query, Resolver } from '@nestjs/graphql';
import { checkLocale, LOCALE_ARG } from '../shared/graphql/catalog.args.js';
import { toMuseumModel } from './museum.mapper.js';
import { MuseumModel } from './museum.model.js';
import { LookupsRepository } from './lookups.repository.js';

@Resolver()
export class MuseumsResolver {
  constructor(private readonly repo: LookupsRepository) {}

  @Query(() => [MuseumModel], {
    description: 'Museums by English name; filter paintings by one',
  })
  async museums(
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<MuseumModel[]> {
    checkLocale(locale);
    const rows = await this.repo.listMuseums();
    return rows.map((row) => toMuseumModel(row, locale));
  }
}
