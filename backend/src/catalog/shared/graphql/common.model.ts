import { Field, Int, ObjectType } from '@nestjs/graphql';

/** The GraphQL types every catalog feature uses. */

@ObjectType({
  description:
    'A lookup value (country, keyword, profession, art type, music genre, mood), named in the requested locale',
})
export class Term {
  @Field()
  slug: string;

  @Field({ description: 'In the requested locale, else English' })
  name: string;
}

@ObjectType({
  description: "A painting's keyword, named in the requested locale",
})
export class Keyword {
  @Field()
  slug: string;

  @Field({ description: 'In the requested locale, else English' })
  name: string;

  @Field(() => Int, {
    description:
      'How much the keyword says about this painting, 1 (ordinary) to 10',
  })
  weight: number;
}

@ObjectType()
export class Language {
  @Field({ description: 'ISO 639-1 code' })
  code: string;

  @Field({ description: 'In the requested locale, else English' })
  name: string;
}

@ObjectType({
  description:
    'A year or a range: 1665 has from = to = 1665. Negative years are BCE.',
})
export class YearRange {
  @Field(() => Int)
  from: number;

  @Field(() => Int)
  to: number;

  @Field({ description: 'Approximate ("c. 1665")' })
  circa: boolean;
}
