import {
  Field,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  WorkItem,
  WorkKind,
  WorkRefInput,
  type WorkItemValue,
} from '../catalog/works/works.model.js';

export enum CollectionType {
  GALLERY = 'gallery',
  PLAYLIST = 'playlist',
}
registerEnumType(CollectionType, {
  name: 'CollectionType',
  description:
    'A gallery holds paintings, music, poems and novels; a playlist, tracks',
});

export enum Visibility {
  PUBLIC = 'public',
  PRIVATE = 'private',
}
registerEnumType(Visibility, {
  name: 'Visibility',
  description: 'Public: anyone can open it. Private: only its owner',
});

@ObjectType('CollectionOwner')
export class CollectionOwnerModel {
  @Field()
  name: string;

  @Field(() => String, { nullable: true, description: 'Avatar URL' })
  avatar: string | null;
}

@ObjectType('KindCount')
export class KindCountModel {
  @Field(() => WorkKind)
  kind: WorkKind;

  @Field(() => Int)
  count: number;
}

@ObjectType('CollectionItem', {
  description: 'A work in a gallery or playlist',
})
export class CollectionItemModel {
  @Field(() => WorkKind)
  kind: WorkKind;

  @Field(() => ID)
  id: string;

  @Field(() => Int, { description: 'From 0, in order' })
  position: number;

  @Field()
  addedAt: Date;

  @Field(() => WorkItem)
  item: WorkItemValue;
}

@ObjectType('Collection', { description: "A member's gallery or playlist" })
export class CollectionModel {
  @Field(() => ID)
  id: string;

  @Field(() => CollectionType)
  type: CollectionType;

  @Field()
  name: string;

  @Field(() => String, { nullable: true })
  description: string | null;

  @Field(() => Visibility)
  visibility: Visibility;

  @Field()
  createdAt: Date;

  @Field({
    description: 'Its name, description, visibility or works last changed',
  })
  updatedAt: Date;

  @Field(() => CollectionOwnerModel)
  owner: CollectionOwnerModel;

  @Field({ description: 'The visitor owns it' })
  mine: boolean;

  // itemCount, kindCounts, items, has, likes, liked: field resolvers.

  ownerId: string;
  /** Who is looking: null for a guest. */
  viewerId: string | null;
}

@InputType('CreateCollectionInput')
export class CreateCollectionInput {
  @Field(() => CollectionType)
  type: CollectionType;

  @Field({ description: '1 to 80 characters' })
  name: string;

  @Field(() => String, { nullable: true, description: 'Up to 1000 characters' })
  description?: string | null;

  @Field(() => Visibility, { defaultValue: Visibility.PRIVATE })
  visibility: Visibility;

  @Field(() => [WorkRefInput], {
    nullable: true,
    description: 'Works to start with, in order',
  })
  items?: WorkRefInput[] | null;
}

@InputType('UpdateCollectionInput')
export class UpdateCollectionInput {
  @Field(() => String, { nullable: true })
  name?: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'An empty one takes the description away',
  })
  description?: string | null;

  @Field(() => Visibility, { nullable: true })
  visibility?: Visibility | null;
}
