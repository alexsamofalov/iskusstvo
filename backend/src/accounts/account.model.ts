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

  @Field(() => String, {
    nullable: true,
    description: 'Public URL of the 512 px avatar',
  })
  avatar!: string | null;

  @Field({
    description:
      'Whether the owner has a password they know: false after signing up with Google, until one is set',
  })
  hasPassword!: boolean;

  @Field(() => [String], { description: 'Identity providers linked: "google"' })
  providers!: string[];
}
