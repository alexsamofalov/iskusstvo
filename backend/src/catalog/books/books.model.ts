import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import { Connection, NEWEST_FIRST } from '../shared/graphql/connection.js';
import type { LiteraryKind } from '../literature/literature.repository.js';
import { YearRange } from '../shared/graphql/common.model.js';

@ObjectType('Book', {
  description:
    'An edition in one language, with its file; its texts are as printed, not translated',
})
export class BookModel {
  @Field(() => ID)
  id: string;

  @Field({ description: 'Stable, for URLs' })
  slug: string;

  @Field({ description: 'In the language of the book' })
  title: string;

  @Field(() => String, { nullable: true })
  subtitle: string | null;

  @Field(() => String, { nullable: true })
  description: string | null;

  @Field(() => String, { nullable: true })
  publisher: string | null;

  @Field(() => String, { nullable: true })
  isbn: string | null;

  @Field(() => YearRange, {
    nullable: true,
    description: 'Publication year; null when undated',
  })
  year: YearRange | null;

  @Field(() => Int, {
    nullable: true,
    description:
      'Minutes an adult takes to read the book file, from its words; null without a file or text',
  })
  readingMinutes: number | null;

  // language, file, cover, contents: field resolvers.

  languageCode: string;
  documentId: string | null;
  imageId: string | null;
  /** The locale names of nested things (languages, artists, works) are resolved in. */
  locale: string;
}

@ObjectType('BookEntry', {
  description: 'A work in a book: exactly one of novel and poem is set',
})
export class BookEntryModel {
  @Field(() => Int, { description: 'Order in the book, from 0' })
  position: number;

  @Field(() => Int, {
    nullable: true,
    description: 'First pdf page; null in an epub',
  })
  pageStart: number | null;

  @Field(() => Int, { nullable: true, description: 'Last pdf page' })
  pageEnd: number | null;

  @Field({
    description:
      'True when the book’s language differs from the work’s original language',
  })
  isTranslation: boolean;

  // novel, poem: field resolvers.

  kind: LiteraryKind;
  workId: string;
  locale: string;
}

@ObjectType('BookEdition', {
  description: 'A book that contains a work, and where',
})
export class BookEditionModel {
  @Field(() => BookModel)
  book: BookModel;

  @Field(() => Int, { nullable: true, description: 'Null in an epub' })
  pageStart: number | null;

  @Field(() => Int, { nullable: true })
  pageEnd: number | null;

  @Field({
    description:
      'True when the book’s language differs from the work’s original language',
  })
  isTranslation: boolean;
}

@ObjectType({ description: NEWEST_FIRST })
export class BookConnection extends Connection(BookModel, 'Book') {}

@InputType({
  description: 'Every field narrows the list (AND); values are slugs',
})
export class BookFilter {
  @Field({ nullable: true, description: 'ISO 639-1 code' })
  language?: string;

  @Field({ nullable: true, description: 'Novel slug: books containing it' })
  novel?: string;

  @Field({ nullable: true, description: 'Poem slug: books containing it' })
  poem?: string;
}
