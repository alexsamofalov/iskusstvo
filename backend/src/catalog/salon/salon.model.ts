import { Field, ObjectType } from '@nestjs/graphql';
import { NovelModel, PoemModel } from '../literature/literature.model.js';
import { MusicTrackModel } from '../music/music-track.model.js';
import { PaintingModel } from '../paintings/painting.model.js';
import { Term } from '../shared/graphql/common.model.js';

@ObjectType('SalonSet', {
  description: 'A painting, a piece of music and a poem in one mood',
})
export class SalonSetModel {
  @Field(() => PaintingModel, { nullable: true })
  painting!: PaintingModel | null;

  @Field(() => MusicTrackModel, { nullable: true })
  track!: MusicTrackModel | null;

  @Field(() => PoemModel, { nullable: true })
  poem!: PoemModel | null;
}

@ObjectType('Salon', {
  description:
    "A day's picks, the same for everyone that day: works ready to show (an image, audio, a poem's text, a novel's epub)",
})
export class SalonModel {
  @Field({ description: 'The day, as YYYY-MM-DD' })
  date!: string;

  @Field(() => Term, {
    nullable: true,
    description: 'The mood of the set and the dialogue',
  })
  mood!: Term | null;

  @Field(() => PaintingModel, { nullable: true })
  painting!: PaintingModel | null;

  @Field(() => MusicTrackModel, { nullable: true })
  track!: MusicTrackModel | null;

  @Field(() => PoemModel, { nullable: true })
  poem!: PoemModel | null;

  @Field(() => NovelModel, { nullable: true })
  novel!: NovelModel | null;

  @Field(() => [PaintingModel], {
    description: 'Two paintings in the mood, hung side by side',
  })
  dialogue!: PaintingModel[];

  @Field(() => SalonSetModel)
  set!: SalonSetModel;
}

@ObjectType('Pairing', {
  description: "A piece of music and a poem in one of a painting's moods",
})
export class PairingModel {
  @Field(() => Term, { nullable: true })
  mood!: Term | null;

  @Field(() => MusicTrackModel, { nullable: true })
  track!: MusicTrackModel | null;

  @Field(() => PoemModel, { nullable: true })
  poem!: PoemModel | null;
}
