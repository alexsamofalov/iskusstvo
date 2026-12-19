import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import { YearRange } from '../shared/graphql/common.model.js';
import { Connection, NEWEST_FIRST } from '../shared/graphql/connection.js';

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

  // styles, keywords, artists, image: field resolvers.

  imageId: string | null;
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

  @Field(() => Int, {
    nullable: true,
    description:
      'Paintings whose years overlap [yearFrom, yearTo]; undated ones are left out',
  })
  yearFrom?: number;

  @Field(() => Int, { nullable: true })
  yearTo?: number;
}
