import { Field, ObjectType } from '@nestjs/graphql';
import { Term } from '../shared/graphql/common.model.js';

@ObjectType('Museum', {
  description: 'A museum or collection that keeps paintings',
})
export class MuseumModel {
  @Field()
  slug: string;

  @Field({ description: 'In the requested locale, else English' })
  name: string;

  @Field(() => Term, { nullable: true })
  country: Term | null;

  @Field(() => String, {
    nullable: true,
    description: 'Wikidata item id, e.g. Q160236',
  })
  wikidataId: string | null;
}
