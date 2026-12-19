import { Field, ObjectType } from '@nestjs/graphql';

@ObjectType('Style', {
  description: 'An artistic style or movement, named in the requested locale',
})
export class StyleModel {
  @Field()
  slug: string;

  @Field({ description: 'In the requested locale, else English' })
  name: string;

  // artTypes: field resolver.
  /** The locale the nested fields are resolved in (not exposed). */
  locale: string;
}
