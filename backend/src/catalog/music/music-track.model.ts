import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import { YearRange } from '../shared/graphql/common.model.js';
import { Connection, NEWEST_FIRST } from '../shared/graphql/connection.js';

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

  @Field({ nullable: true, description: 'Mood slug, e.g. "calm"' })
  mood?: string;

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
