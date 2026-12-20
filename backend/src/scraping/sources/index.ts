import type { Type } from '@nestjs/common';
import type { PaintingSource } from '../painting-source.js';

/** Every painting source, in the order they run for a painter. */
export const SOURCE_CLASSES: Type<PaintingSource>[] = [];
