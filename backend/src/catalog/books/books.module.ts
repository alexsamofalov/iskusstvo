import { Module } from '@nestjs/common';
import { LiteratureModule } from '../literature/literature.module.js';
import { SourcesModule } from '../sources/sources.module.js';
import { LookupsModule } from '../lookups/lookups.module.js';
import { MediaModule } from '../media/media.module.js';
import { BooksLoaders } from './books.loaders.js';
import { BooksRepository } from './books.repository.js';
import {
  BookEntriesResolver,
  BooksResolver,
  NovelBooksResolver,
  PoemBooksResolver,
} from './books.resolver.js';

/** Books: editions holding novels and poems, each in one language. */
@Module({
  imports: [LookupsModule, MediaModule, LiteratureModule, SourcesModule],
  providers: [
    BooksRepository,
    BooksLoaders,
    BooksResolver,
    BookEntriesResolver,
    NovelBooksResolver,
    PoemBooksResolver,
  ],
  exports: [BooksRepository],
})
export class BooksModule {}
