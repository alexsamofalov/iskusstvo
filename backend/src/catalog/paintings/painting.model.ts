import { Field, Float, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import { YearRange } from '../shared/graphql/common.model.js';
import { Connection, NEWEST_FIRST } from '../shared/graphql/connection.js';

@ObjectType({ description: 'Unframed size; either side may be unknown' })
export class Dimensions {
  @Field(() => Float, { nullable: true })
  widthCm: number | null;

  @Field(() => Float, { nullable: true })
  heightCm: number | null;
}

@ObjectType('Painting')
export class PaintingModel {
  @Field(() => ID)
  id: string;

  @Field()
  slug: string;

  @Field({
    description: 'In the requested locale, else English, else the slug',
  })
  name: string;

  @Field(() => String, { nullable: true })
  description: string | null;

  @Field(() => YearRange, { nullable: true, description: 'Null when undated' })
  year: YearRange | null;

  @Field(() => String, {
    nullable: true,
    description:
      'What it is made of, e.g. "Oil on canvas"; localized like the name',
  })
  medium: string | null;

  @Field(() => Dimensions, {
    nullable: true,
    description: 'Null when the size is unknown',
  })
  dimensions: Dimensions | null;

  @Field(() => String, {
    nullable: true,
    description: 'The museum\'s number for it, e.g. "29.100.5"',
  })
  inventoryNumber: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'Wikidata item id, e.g. Q45585',
  })
  wikidataId: string | null;

  // styles, keywords, moods, artists, museum, sources, image: field resolvers.

  imageId: string | null;
  museumId: string | null;
  locale: string;
}

@ObjectType({ description: NEWEST_FIRST })
export class PaintingConnection extends Connection(PaintingModel, 'Painting') {}

@InputType({
  description: 'Every field narrows the list (AND); values are slugs',
})
export class PaintingFilter {
  @Field({ nullable: true, description: 'Artist slug' })
  artist?: string;

  @Field({ nullable: true })
  style?: string;

  @Field({ nullable: true })
  keyword?: string;

  @Field({ nullable: true, description: 'Mood slug, e.g. "calm"' })
  mood?: string;

  @Field({ nullable: true, description: 'Museum slug: the paintings it keeps' })
  museum?: string;

  @Field(() => Int, {
    nullable: true,
    description:
      'Paintings whose years overlap [yearFrom, yearTo]; undated ones are left out',
  })
  yearFrom?: number;

  @Field(() => Int, { nullable: true })
  yearTo?: number;
}
