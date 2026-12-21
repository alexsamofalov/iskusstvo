import { yearRange } from '../shared/graphql/common.mapper.js';
import type { LocalizedAlbum, LocalizedTrack } from './music.repository.js';
import type { MusicAlbumModel, MusicTrackModel } from './music-track.model.js';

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
    position: row.albumPosition,
    albumId: row.albumId,
    audioId: row.audioId,
    imageId: row.imageId,
    locale,
  };
}

export function toAlbumModel(
  row: LocalizedAlbum,
  locale: string,
): MusicAlbumModel {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    year: yearRange(row),
    imageId: row.imageId,
    locale,
  };
}
