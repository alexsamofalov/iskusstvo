import { Field, ID, ObjectType } from '@nestjs/graphql';

@ObjectType('Account', { description: 'The signed-in person' })
export class AccountModel {
  @Field(() => ID)
  id!: string;

  @Field()
  name!: string;

  @Field()
  email!: string;

  @Field({ description: 'Whether the owner proved the address' })
  emailVerified!: boolean;

  @Field(() => String, { nullable: true, description: 'ISO 3166-1 alpha-2' })
  country!: string | null;

  @Field({
    description: 'False after signing up with Google, until a password is set',
  })
  hasPassword!: boolean;

  @Field(() => [String], { description: 'Identity providers linked: "google"' })
  providers!: string[];
}
