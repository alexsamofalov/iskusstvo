import { Field, ObjectType } from '@nestjs/graphql';

@ObjectType('Source', {
  description:
    'A record this data came from: a Wikidata item, a museum object, a Wikipedia article…',
})
export class SourceModel {
  @Field({
    description:
      'wikidata, wikipedia, met, artic, cleveland, rijksmuseum, nga, claude…',
  })
  source: string;

  @Field({
    description: 'The id in that source: Q5582, 436535, "en:Vincent van Gogh"…',
  })
  externalId: string;

  @Field(() => String, { nullable: true, description: 'Its page, for people' })
  url: string | null;
}
