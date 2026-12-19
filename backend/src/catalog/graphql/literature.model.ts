import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import { PageInfo } from '../../images/graphql/image.model.js';
import { YearRange } from './catalog.model.js';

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

  // originalLanguage, styles, keywords, artists, books: field resolvers.

  /** ISO code of the language it was written in. */
  languageCode: string;
  /** The locale the nested fields are resolved in (not exposed). */
  locale: string;
}

@ObjectType('Novel', { description: 'A novel (the work, not an edition)' })
export class NovelModel extends LiteraryWorkModel {}

@ObjectType('Poem', { description: 'A poem (the work, not an edition)' })
export class PoemModel extends LiteraryWorkModel {}

@ObjectType()
export class NovelEdge {
  @Field()
  cursor: string;

  @Field(() => NovelModel)
  node: NovelModel;
}

@ObjectType({ description: 'Newest first, cursor-based (Relay connection)' })
export class NovelConnection {
  @Field(() => [NovelEdge])
  edges: NovelEdge[];

  @Field(() => PageInfo)
  pageInfo: PageInfo;
}

@ObjectType()
export class PoemEdge {
  @Field()
  cursor: string;

  @Field(() => PoemModel)
  node: PoemModel;
}

@ObjectType({ description: 'Newest first, cursor-based (Relay connection)' })
export class PoemConnection {
  @Field(() => [PoemEdge])
  edges: PoemEdge[];

  @Field(() => PageInfo)
  pageInfo: PageInfo;
}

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
