import { Field, ID, Int, ObjectType } from '@nestjs/graphql';
import { PageInfo } from '../images/graphql/image.model.js';
import {
  WorkItem,
  WorkKind,
  type WorkItemValue,
} from '../catalog/works/works.model.js';

@ObjectType('WorkState', {
  description:
    'An item as the visitor sees it: its likes, and whether they liked and saved it',
})
export class WorkStateModel {
  @Field(() => WorkKind)
  kind: WorkKind;

  @Field(() => ID)
  id: string;

  @Field(() => Int, { description: 'How many members like it' })
  likes: number;

  @Field({ description: 'The visitor likes it; false for a guest' })
  liked: boolean;

  @Field({
    description: 'The visitor saved it to their favorites; false for a guest',
  })
  favorited: boolean;
}

@ObjectType('SavedWork', { description: 'An item a member liked or saved' })
export class SavedWorkModel {
  @Field(() => WorkKind)
  kind: WorkKind;

  @Field(() => ID)
  id: string;

  @Field({ description: 'When they liked or saved it' })
  at: Date;

  @Field(() => WorkItem)
  item: WorkItemValue;
}

@ObjectType('SavedWorkEdge')
class SavedWorkEdge {
  @Field()
  cursor: string;

  @Field(() => SavedWorkModel)
  node: SavedWorkModel;
}

@ObjectType('SavedWorkConnection', {
  description: 'Newest first, cursor-based (Relay connection)',
})
export class SavedWorkConnection {
  @Field(() => [SavedWorkEdge])
  edges: SavedWorkEdge[];

  @Field(() => PageInfo)
  pageInfo: PageInfo;
}
