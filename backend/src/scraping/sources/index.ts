import type { Type } from '@nestjs/common';
import type { PaintingSource } from '../painting-source.js';
import { ClevelandSource } from './cleveland.source.js';
import { MetSource } from './met.source.js';
import { NgaSource } from './nga.source.js';
import { RijksmuseumSource } from './rijksmuseum.source.js';
import { WikidataSource } from './wikidata.source.js';

/**
 * Every painting source, in the order they run for a painter. The Art Institute of Chicago
 * was one until its firewall (Cloudflare) kept blocking our API calls and image downloads;
 * its records already in the catalog stay.
 */
export const SOURCE_CLASSES: Type<PaintingSource>[] = [
  WikidataSource,
  MetSource,
  ClevelandSource,
  RijksmuseumSource,
  NgaSource,
];
