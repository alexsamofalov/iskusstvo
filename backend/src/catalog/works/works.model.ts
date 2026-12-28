import {
  createUnionType,
  Field,
  ID,
  InputType,
  registerEnumType,
} from '@nestjs/graphql';
import { ArtistModel } from '../artists/artist.model.js';
import { NovelModel, PoemModel } from '../literature/literature.model.js';
import { MusicTrackModel } from '../music/music-track.model.js';
import { PaintingModel } from '../paintings/painting.model.js';

/** The kinds of catalog item a member can like, save or collect, by their database name. */
export enum WorkKind {
  PAINTING = 'painting',
  TRACK = 'track',
  POEM = 'poem',
  NOVEL = 'novel',
  ARTIST = 'artist',
}

registerEnumType(WorkKind, {
  name: 'WorkKind',
  description:
    'A kind of catalog item: a painting, a track, a poem, a novel or an artist',
});

/** Which catalog item: its kind and id. */
export interface WorkRef {
  kind: WorkKind;
  id: string;
}

@InputType('WorkRefInput')
export class WorkRefInput implements WorkRef {
  @Field(() => WorkKind)
  kind: WorkKind;

  @Field(() => ID)
  id: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An id the database can look up: anything else names no item. */
export const isUuid = (id: string) => UUID.test(id);

/** Tags a model with its kind, for the union to tell the types apart. */
export const KIND = Symbol('kind');

export type WorkItemValue = (
  PaintingModel | MusicTrackModel | NovelModel | PoemModel | ArtistModel
) & { [KIND]: WorkKind };

const TYPES = {
  [WorkKind.PAINTING]: PaintingModel,
  [WorkKind.TRACK]: MusicTrackModel,
  [WorkKind.POEM]: PoemModel,
  [WorkKind.NOVEL]: NovelModel,
  [WorkKind.ARTIST]: ArtistModel,
};

export const WorkItem = createUnionType({
  name: 'WorkItem',
  description: 'A catalog item a member liked, saved or collected',
  types: () =>
    [
      PaintingModel,
      MusicTrackModel,
      PoemModel,
      NovelModel,
      ArtistModel,
    ] as const,
  resolveType: (value: WorkItemValue) => TYPES[value[KIND]],
});
