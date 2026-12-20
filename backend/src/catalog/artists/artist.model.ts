import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import { Connection, NEWEST_FIRST } from '../shared/graphql/connection.js';

@ObjectType('Artist')
export class ArtistModel {
  @Field(() => ID)
  id: string;

  @Field({ description: 'Stable, language-neutral, for URLs' })
  slug: string;

  @Field({
    description: 'In the requested locale, else English, else the slug',
  })
  name: string;

  @Field(() => String, { nullable: true })
  biography: string | null;

  @Field(() => Int, { nullable: true })
  birthYear: number | null;

  @Field(() => Int, { nullable: true })
  deathYear: number | null;

  @Field(() => String, {
    nullable: true,
    description: 'Wikidata item id, e.g. Q5582',
  })
  wikidataId: string | null;

  @Field(() => Int, {
    nullable: true,
    description:
      "Place on the list of the world's top painters (1 first), by Wikipedia coverage",
  })
  topRank: number | null;

  // styles, countries, languages, keywords, professions, images, sources, related artists,
  // paintings: field resolvers.

  /** The locale the nested fields are resolved in (not exposed). */
  locale: string;
}

@ObjectType({ description: NEWEST_FIRST })
export class ArtistConnection extends Connection(ArtistModel, 'Artist') {}

@InputType({
  description: 'Every field narrows the list (AND); values are slugs',
})
export class ArtistFilter {
  @Field({ nullable: true })
  style?: string;

  @Field({ nullable: true })
  profession?: string;

  @Field({ nullable: true })
  country?: string;

  @Field({ nullable: true })
  keyword?: string;

  @Field({
    nullable: true,
    description: 'ISO 639-1 code: writers in this language',
  })
  language?: string;
}
