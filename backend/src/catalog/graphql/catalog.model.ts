import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import { YearRange } from '../shared/graphql/common.model.js';
import { Connection, NEWEST_FIRST } from '../shared/graphql/connection.js';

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

  // styles, countries, languages, keywords, professions, images, paintings: field resolvers.

  /** The locale the nested fields are resolved in (not exposed). */
  locale: string;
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

  // styles, keywords, artists, image: field resolvers.

  imageId: string | null;
  locale: string;
}

@ObjectType('MusicTrack', {
  description: 'A piece of music: a song, a movement, a recording',
})
export class MusicTrackModel {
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

  @Field(() => String, {
    nullable: true,
    description: 'In the requested locale (a translation), else English',
  })
  lyrics: string | null;

  @Field(() => YearRange, { nullable: true, description: 'Null when undated' })
  year: YearRange | null;

  // styles, genres, keywords, languages, artists, audio, cover: field resolvers.

  audioId: string | null;
  imageId: string | null;
  locale: string;
}

@ObjectType({ description: NEWEST_FIRST })
export class ArtistConnection extends Connection(ArtistModel, 'Artist') {}

@ObjectType({ description: NEWEST_FIRST })
export class PaintingConnection extends Connection(PaintingModel, 'Painting') {}

@ObjectType({ description: NEWEST_FIRST })
export class MusicTrackConnection extends Connection(
  MusicTrackModel,
  'MusicTrack',
) {}

@InputType({
  description: 'Every field narrows the list (AND); values are slugs',
})
export class MusicTrackFilter {
  @Field({ nullable: true, description: 'Artist slug' })
  artist?: string;

  @Field({ nullable: true })
  style?: string;

  @Field({ nullable: true, description: 'Music genre slug' })
  genre?: string;

  @Field({ nullable: true })
  keyword?: string;

  @Field({
    nullable: true,
    description: 'ISO 639-1 code: tracks sung in this language',
  })
  language?: string;

  @Field(() => Int, {
    nullable: true,
    description:
      'Tracks whose years overlap [yearFrom, yearTo]; undated ones are left out',
  })
  yearFrom?: number;

  @Field(() => Int, { nullable: true })
  yearTo?: number;
}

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

  @Field(() => Int, {
    nullable: true,
    description:
      'Paintings whose years overlap [yearFrom, yearTo]; undated ones are left out',
  })
  yearFrom?: number;

  @Field(() => Int, { nullable: true })
  yearTo?: number;
}
