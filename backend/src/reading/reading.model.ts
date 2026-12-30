import {
  Field,
  Float,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { BookModel } from '../catalog/books/books.model.js';

export enum ReadingStatus {
  READING = 'reading',
  FINISHED = 'finished',
}
registerEnumType(ReadingStatus, {
  name: 'ReadingStatus',
  description: 'Books being read, or books read',
});

@ObjectType('ReadingProgress', { description: 'Where you are in a book' })
export class ReadingProgressModel {
  @Field(() => ID)
  bookId: string;

  @Field(() => Int, { description: 'The chapter, from 0' })
  chapter: number;

  @Field(() => Float, { description: 'How far down the chapter, 0–1' })
  at: number;

  @Field(() => Float, { description: 'How far through the book, 0–1' })
  progress: number;

  @Field()
  startedAt: Date;

  @Field({ description: 'When the place was last read' })
  updatedAt: Date;

  @Field(() => Date, { nullable: true, description: 'When you finished it' })
  finishedAt: Date | null;

  @Field(() => Int, {
    nullable: true,
    description:
      'Minutes left to read, from the book’s reading time; 0 once read',
  })
  minutesLeft: number | null;

  @Field(() => BookModel)
  book: BookModel;
}

@InputType('ReadingPlaceInput')
export class ReadingPlaceInput {
  @Field(() => ID)
  bookId: string;

  @Field(() => Int)
  chapter: number;

  @Field(() => Float)
  at: number;

  @Field(() => Float)
  progress: number;

  @Field(() => Date, {
    nullable: true,
    description: 'When it was read (default now); a later place wins',
  })
  readAt?: Date | null;
}
