import { ArchiveSource } from './archive.source.js';
import { CommonsSource } from './commons.source.js';

/**
 * The recording sources, in the order they are tried for each composer: Commons first, its
 * titles are better; the Internet Archive fills up.
 */
export const RECORDING_SOURCE_CLASSES = [CommonsSource, ArchiveSource];
