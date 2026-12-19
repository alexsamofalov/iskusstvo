import { yearRange } from '../shared/graphql/common.mapper.js';
import type { LocalizedTrack } from './music.repository.js';
import type { MusicTrackModel } from './music-track.model.js';

export function toTrackModel(
  row: LocalizedTrack,
  locale: string,
): MusicTrackModel {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    lyrics: row.lyrics,
    year: yearRange(row),
    audioId: row.audioId,
    imageId: row.imageId,
    locale,
  };
}
