import { GutenbergSource } from './gutenberg.source.js';
import { WikisourceSource } from './wikisource.source.js';

/** The literature sources, in the order they are tried: Project Gutenberg, then Wikisource. */
export const LITERATURE_SOURCE_CLASSES = [GutenbergSource, WikisourceSource];
