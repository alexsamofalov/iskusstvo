import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import { PageInfo } from '../../images/graphql/image.model.js';

@ObjectType({
  description:
    'A lookup value (country, keyword, profession, art type, music genre), named in the requested locale',
})
export class Term {
  @Field()
  slug: string;

  @Field({ description: 'In the requested locale, else English' })
  name: string;
}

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

@ObjectType()
export class ArtistEdge {
  @Field()
  cursor: string;

  @Field(() => ArtistModel)
  node: ArtistModel;
}

@ObjectType({ description: 'Newest first, cursor-based (Relay connection)' })
export class ArtistConnection {
  @Field(() => [ArtistEdge])
  edges: ArtistEdge[];

  @Field(() => PageInfo)
  pageInfo: PageInfo;
}

@ObjectType()
export class PaintingEdge {
  @Field()
  cursor: string;

  @Field(() => PaintingModel)
  node: PaintingModel;
}

@ObjectType({ description: 'Newest first, cursor-based (Relay connection)' })
export class PaintingConnection {
  @Field(() => [PaintingEdge])
  edges: PaintingEdge[];

  @Field(() => PageInfo)
  pageInfo: PageInfo;
}

@ObjectType()
export class MusicTrackEdge {
  @Field()
  cursor: string;

  @Field(() => MusicTrackModel)
  node: MusicTrackModel;
}

@ObjectType({ description: 'Newest first, cursor-based (Relay connection)' })
export class MusicTrackConnection {
  @Field(() => [MusicTrackEdge])
  edges: MusicTrackEdge[];

  @Field(() => PageInfo)
  pageInfo: PageInfo;
}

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
