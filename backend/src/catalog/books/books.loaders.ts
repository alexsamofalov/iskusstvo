import { Injectable } from '@nestjs/common';
import type { LiteraryKind } from '../literature/literature.repository.js';
import { batch, keyed, RequestLoaders } from '../shared/request-loaders.js';
import {
  BooksRepository,
  type BookEntryRow,
  type EditionRow,
} from './books.repository.js';

function createBooksLoaders(repo: BooksRepository) {
  return {
    contents: batch<BookEntryRow[]>((ids) => repo.contentsByBook(ids), []),
    /** The books containing each work; one loader per kind and language asked for. */
    editions: keyed((key: `${LiteraryKind}:${string}`) => {
      const [kind, language] = key.split(':') as [LiteraryKind, string];
      return batch<EditionRow[]>(
        (ids) => repo.editionsByWork(kind, ids, language || undefined),
        [],
      );
    }),
  };
}

@Injectable()
export class BooksLoaders extends RequestLoaders<
  ReturnType<typeof createBooksLoaders>
> {
  constructor(private readonly repo: BooksRepository) {
    super();
  }

  protected create() {
    return createBooksLoaders(this.repo);
  }
}
