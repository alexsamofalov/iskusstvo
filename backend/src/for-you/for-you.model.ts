import { Field, ID, ObjectType } from '@nestjs/graphql';
import {
  WorkItem,
  WorkKind,
  type WorkItemValue,
} from '../catalog/works/works.model.js';

@ObjectType('FeedWork', {
  description: 'A work in the feed for you, or related to another',
})
export class FeedWorkModel {
  @Field(() => WorkKind)
  kind: WorkKind;

  @Field(() => ID)
  id: string;

  @Field(() => WorkItem)
  item: WorkItemValue;

  @Field({
    description:
      'It shares artists, styles, moods or keywords with what the visitor liked',
  })
  related: boolean;
}

@ObjectType('ForYouPage', {
  description:
    'A page of the endless feed: paintings with music, a poem and a novel among them',
})
export class ForYouPageModel {
  @Field(() => [FeedWorkModel])
  items: FeedWorkModel[];

  @Field(() => String, {
    nullable: true,
    description: 'Pass as `after` for the next page; null at the end',
  })
  next: string | null;

  @Field({
    description:
      'Picked from what the visitor liked; false for a guest or before their first like (the most liked works, then the rest)',
  })
  personal: boolean;
}
