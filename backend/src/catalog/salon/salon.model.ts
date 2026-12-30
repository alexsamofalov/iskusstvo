import { Field, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import { ReadingLength } from './browse.js';
import { ArtistModel } from '../artists/artist.model.js';
import { NovelModel, PoemModel } from '../literature/literature.model.js';
import { MusicTrackModel } from '../music/music-track.model.js';
import { PaintingModel } from '../paintings/painting.model.js';
import { Term } from '../shared/graphql/common.model.js';

export enum SuggestionType {
  ARTIST = 'ARTIST',
  WORK = 'WORK',
}

registerEnumType(SuggestionType, {
  name: 'SuggestionType',
  description: 'What a search suggests: an artist, or a work',
});

@ObjectType('Suggestion', {
  description:
    'An artist or a work a search box suggests: artists first, then works',
})
export class SuggestionModel {
  @Field(() => SuggestionType)
  type!: SuggestionType;

  @Field()
  slug!: string;

  @Field({ description: "The artist's or the work's name" })
  name!: string;

  @Field(() => Int, { nullable: true, description: 'An artist: born' })
  birthYear!: number | null;

  @Field(() => Int, { nullable: true, description: 'An artist: died' })
  deathYear!: number | null;

  @Field(() => Int, {
    nullable: true,
    description: 'An artist: how many works of the kind there are to show',
  })
  works!: number | null;

  @Field(() => String, {
    nullable: true,
    description: 'A work: its first credited artist',
  })
  artistName!: string | null;

  @Field(() => Int, { nullable: true, description: 'A work: its year' })
  year!: number | null;
}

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

@ObjectType('TermCount', {
  description: 'A country or mood, with how many works the choice has in it',
})
export class TermCountModel {
  @Field(() => Term)
  term!: Term;

  @Field(() => Int)
  works!: number;
}

@ObjectType('CenturyCount', {
  description: 'A century, with how many works the choice has from it',
})
export class CenturyCountModel {
  @Field(() => Int, {
    description:
      "19 for the 19th century (1801–1900), -5 for the 5th BCE: by the work's year, or by when its artist was 40",
  })
  century!: number;

  @Field(() => Int)
  works!: number;
}

/** Where works come from and when, to choose them by. */
@ObjectType({ isAbstract: true })
abstract class FacetsModel {
  @Field(() => ArtistModel, {
    nullable: true,
    description: 'The artist chosen, when the works are one artist’s',
  })
  artist?: ArtistModel | null;

  @Field(() => [TermCountModel], {
    description:
      "The lead artists' countries, most works first, within the chosen century (the chosen country first)",
  })
  countries!: TermCountModel[];

  @Field(() => [CenturyCountModel], {
    description: 'Centuries, earliest first, within the chosen country',
  })
  centuries!: CenturyCountModel[];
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
export class ListeningModel extends FacetsModel {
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

registerEnumType(ReadingLength, {
  name: 'ReadingLength',
  description:
    'How long a novel takes to read, by its words: up to 10 minutes, 30, an hour, three hours, or longer',
});

@ObjectType('LengthCount', {
  description: 'A reading length, with how many novels the choice has up to it',
})
export class LengthCountModel {
  @Field(() => ReadingLength)
  length!: ReadingLength;

  @Field(() => Int, {
    description:
      'Up to this length (an hour counts the half-hour ones too); LONGER: the rest',
  })
  works!: number;
}

@ObjectType('Shelf', {
  description:
    'Novels with an epub to read, or poems with a text, alphabetically, and the moods, countries and centuries to choose them by',
})
export class ShelfModel extends FacetsModel {
  @Field(() => [TermCountModel], {
    description: 'Moods, within the chosen country and century',
  })
  moods!: TermCountModel[];

  @Field(() => [NovelModel], { description: 'Empty on a shelf of poems' })
  novels!: NovelModel[];

  @Field(() => [PoemModel], { description: 'Empty on a shelf of novels' })
  poems!: PoemModel[];

  @Field(() => Int, { description: 'How many works the choice matches' })
  total!: number;

  @Field(() => [LengthCountModel], {
    description: 'Novels of each reading length; empty on a shelf of poems',
  })
  lengths!: LengthCountModel[];
}

@ObjectType('GalleryTerm', {
  description: 'A mood or style with how many paintings in it can be shown',
})
export class GalleryTermModel {
  @Field(() => Term)
  term!: Term;

  @Field(() => Int)
  works!: number;
}

@ObjectType('Gallery', {
  description:
    'Paintings ready to show (a ready image, a text about them), the best-known painters first',
})
export class GalleryModel extends FacetsModel {
  @Field(() => [PaintingModel], {
    description: 'Five by well-known painters, different each day',
  })
  featured!: PaintingModel[];

  @Field(() => [PaintingModel])
  paintings!: PaintingModel[];

  @Field(() => Int, { description: 'How many paintings the filters match' })
  total!: number;

  @Field(() => [GalleryTermModel], {
    description: 'Moods, within the chosen style',
  })
  moods!: GalleryTermModel[];

  @Field(() => [GalleryTermModel], {
    description: 'Styles, within the chosen mood',
  })
  styles!: GalleryTermModel[];
}
