import type { LocalizedArtist } from './artists.repository.js';
import type { ArtistModel } from './artist.model.js';

export function toArtistModel(
  row: LocalizedArtist,
  locale: string,
): ArtistModel {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    biography: row.biography,
    birthYear: row.birthYear,
    deathYear: row.deathYear,
    wikidataId: row.wikidataId,
    topRank: row.topRank,
    locale,
  };
}
