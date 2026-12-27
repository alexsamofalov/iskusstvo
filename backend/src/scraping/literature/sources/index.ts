import { GutenbergSource } from './gutenberg.source.js';
import { WikisourcePoemsSource } from './wikisource-poems.source.js';
import { WikisourceSource } from './wikisource.source.js';

/**
 * The literature sources, in the order they are tried: books from Project Gutenberg, then
 * from Wikisource, then single poems' texts from Wikisource.
 */
export const LITERATURE_SOURCE_CLASSES = [
  GutenbergSource,
  WikisourceSource,
  WikisourcePoemsSource,
];
