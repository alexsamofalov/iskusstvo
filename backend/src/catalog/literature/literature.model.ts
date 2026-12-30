import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import { Connection, NEWEST_FIRST } from '../shared/graphql/connection.js';
import { YearRange } from '../shared/graphql/common.model.js';

/**
 * What novels and poems share. Their text is not here: it is in the book files, and a work
 * is listed in the books that contain it.
 */
@ObjectType({ isAbstract: true })
export abstract class LiteraryWorkModel {
  @Field(() => ID)
  id: string;

  @Field({ description: 'Stable, language-neutral, for URLs' })
  slug: string;

  @Field({
    description: 'In the requested locale, else English, else the slug',
  })
  title: string;

  @Field(() => String, { nullable: true })
  description: string | null;

  @Field(() => YearRange, {
    nullable: true,
    description: 'When it was written; null when undated',
  })
  year: YearRange | null;

  // originalLanguage, styles, keywords, artists, books, image: field resolvers.

  /** ISO code of the language it was written in. */
  languageCode: string;
  imageId: string | null;
  /** The locale the nested fields are resolved in (not exposed). */
  locale: string;
}

@ObjectType('Novel', { description: 'A novel (the work, not an edition)' })
export class NovelModel extends LiteraryWorkModel {}

@ObjectType('Poem', { description: 'A poem (the work, not an edition)' })
export class PoemModel extends LiteraryWorkModel {}

@ObjectType('PoemText', { description: "A poem's text in one language" })
export class PoemTextModel {
  @Field({ description: 'Plain text, line breaks as written' })
  text: string;

  @Field({ description: "In another language than the poem's original" })
  isTranslation: boolean;

  // language: field resolver.
  languageCode: string;
  locale: string;
}

@ObjectType({ description: NEWEST_FIRST })
export class NovelConnection extends Connection(NovelModel, 'Novel') {}

@ObjectType({ description: NEWEST_FIRST })
export class PoemConnection extends Connection(PoemModel, 'Poem') {}

@InputType({
  description: 'Every field narrows the list (AND); values are slugs',
})
export class LiteraryWorkFilter {
  @Field({ nullable: true, description: 'Artist slug' })
  artist?: string;

  @Field({ nullable: true })
  style?: string;

  @Field({ nullable: true })
  keyword?: string;

  @Field({ nullable: true, description: 'Mood slug, e.g. "calm"' })
  mood?: string;

  @Field({
    nullable: true,
    description: 'ISO 639-1 code: works written in this language',
  })
  language?: string;

  @Field(() => Int, {
    nullable: true,
    description:
      'Works whose years overlap [yearFrom, yearTo]; undated ones are left out',
  })
  yearFrom?: number;

  @Field(() => Int, { nullable: true })
  yearTo?: number;
}
