import type { Type } from '@nestjs/common';
import type { PaintingSource } from '../painting-source.js';
import { ArticSource } from './artic.source.js';
import { ClevelandSource } from './cleveland.source.js';
import { MetSource } from './met.source.js';
import { NgaSource } from './nga.source.js';
import { RijksmuseumSource } from './rijksmuseum.source.js';
import { WikidataSource } from './wikidata.source.js';

/** Every painting source, in the order they run for a painter. */
export const SOURCE_CLASSES: Type<PaintingSource>[] = [
  WikidataSource,
  MetSource,
  ArticSource,
  ClevelandSource,
  RijksmuseumSource,
  NgaSource,
];
