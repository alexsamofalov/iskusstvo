import { Args, Context, Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { LookupsLoaders } from '../lookups/lookups.loaders.js';
import { badInput } from '../shared/graphql/catalog.args.js';
import { LOCALE_RE, toLanguageModel } from '../shared/graphql/common.mapper.js';
import { Language } from '../shared/graphql/common.model.js';
import { toPoemTextModel } from './literature.mapper.js';
import { PoemModel, PoemTextModel } from './literature.model.js';
import { LiteratureLoaders } from './literature.loaders.js';

/** Adds Poem.texts: a poem's text kept as plain text, in its own language and translations. */
@Resolver(() => PoemModel)
export class PoemTextsResolver {
  constructor(private readonly loaders: LiteratureLoaders) {}

  @ResolveField(() => [PoemTextModel], {
    description:
      'The text as plain text: the original first, then translations; empty when only books have it',
  })
  async texts(
    @Parent() poem: PoemModel,
    @Context() ctx: object,
    @Args('language', {
      type: () => String,
      nullable: true,
      description: 'ISO 639-1 code: only the text in this language',
    })
    language: string | null | undefined,
  ): Promise<PoemTextModel[]> {
    // Absent arguments come as undefined, explicit nulls as null.
    if (language != null && !LOCALE_RE.test(language))
      badInput('language must be an ISO 639 code such as "en" or "ru"');
    const rows = await this.loaders
      .for(ctx, poem.locale)
      .poemTexts(language ?? '')
      .load(poem.id);
    return rows.map((row) => toPoemTextModel(row, poem.locale));
  }
}

@Resolver(() => PoemTextModel)
export class PoemTextLanguageResolver {
  constructor(private readonly lookups: LookupsLoaders) {}

  @ResolveField(() => Language, { description: 'The language of this text' })
  async language(
    @Parent() text: PoemTextModel,
    @Context() ctx: object,
  ): Promise<Language> {
    const row = await this.lookups
      .for(ctx, text.locale)
      .languages.load(text.languageCode);
    // The foreign key guarantees the row; the code stands in if it ever went missing.
    return row
      ? toLanguageModel(row, text.locale)
      : { code: text.languageCode, name: text.languageCode };
  }
}
