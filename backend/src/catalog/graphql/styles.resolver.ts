import {
  Args,
  Context,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { CatalogRepository } from '../catalog.repository.js';
import { checkLocale, LOCALE_ARG } from '../shared/graphql/catalog.args.js';
import { CatalogLoaders } from './catalog.loaders.js';
import { toStyleModel } from './catalog.mapper.js';
import { toTermModel } from '../shared/graphql/common.mapper.js';
import { StyleModel } from './catalog.model.js';
import { Term } from '../shared/graphql/common.model.js';

/** Styles and the kinds of art (painting, music, novel…) they apply to. */
@Resolver(() => StyleModel)
export class StylesResolver {
  constructor(
    private readonly repo: CatalogRepository,
    private readonly loaders: CatalogLoaders,
  ) {}

  @Query(() => [StyleModel], {
    description:
      'Every style by English name; with artType (a slug), only the styles of that kind of art',
  })
  async styles(
    @Args('artType', { type: () => String, nullable: true })
    artType: string | null,
    @Args('locale', LOCALE_ARG) locale: string,
  ): Promise<StyleModel[]> {
    checkLocale(locale);
    const rows = await this.repo.listStyles(artType ?? undefined);
    return rows.map((row) => toStyleModel(row, locale));
  }

  @Query(() => [Term], {
    description: 'Kinds of art (painting, music, novel, poem…) by English name',
  })
  async artTypes(@Args('locale', LOCALE_ARG) locale: string): Promise<Term[]> {
    checkLocale(locale);
    const rows = await this.repo.listArtTypes();
    return rows.map((row) => toTermModel(row, locale));
  }

  // Named apart from the artTypes query above; exposed as Style.artTypes.
  @ResolveField('artTypes', () => [Term], {
    description: 'The kinds of art the style applies to, by English name',
  })
  async styleArtTypes(@Parent() style: StyleModel, @Context() ctx: object) {
    const terms = await this.loaders
      .for(ctx, style.locale)
      .styleArtTypes.load(style.slug);
    return terms.map((t) => toTermModel(t, style.locale));
  }
}
