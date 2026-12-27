import { Field, Int, ObjectType } from '@nestjs/graphql';
import { ArtistModel } from '../artists/artist.model.js';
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

@ObjectType('ListeningComposer')
export class ListeningComposerModel {
  @Field(() => ArtistModel)
  artist!: ArtistModel;

  @Field(() => Int, { description: 'Pieces of theirs ready to play' })
  tracks!: number;
}

@ObjectType('ListeningMood')
export class ListeningMoodModel {
  @Field(() => Term)
  mood!: Term;

  @Field(() => Int, { description: 'Pieces in this mood ready to play' })
  tracks!: number;
}

@ObjectType('Listening', {
  description:
    'Music ready to play (audio, a real title, a text about it), and the composers and moods to choose it by',
})
export class ListeningModel {
  @Field(() => [ListeningComposerModel], {
    description: 'The composers with the most music to play, most first',
  })
  composers!: ListeningComposerModel[];

  @Field(() => [ListeningMoodModel], {
    description:
      "The moods there is music in, most first; only the composer's when one is chosen",
  })
  moods!: ListeningMoodModel[];

  @Field(() => [MusicTrackModel])
  tracks!: MusicTrackModel[];

  @Field(() => Int, { description: 'How many pieces the choice matches' })
  total!: number;
}

@ObjectType('LibraryMood')
export class LibraryMoodModel {
  @Field(() => Term)
  mood!: Term;

  @Field(() => Int, { description: 'Novels and poems in this mood to read' })
  works!: number;
}

@ObjectType('Library', {
  description:
    'Novels with an epub to read and poems with a text, alphabetically, and the moods to choose them by',
})
export class LibraryModel {
  @Field(() => [LibraryMoodModel])
  moods!: LibraryMoodModel[];

  @Field(() => [NovelModel])
  novels!: NovelModel[];

  @Field(() => [PoemModel])
  poems!: PoemModel[];

  @Field(() => Int)
  novelTotal!: number;

  @Field(() => Int)
  poemTotal!: number;
}
