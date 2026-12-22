import { toArtistModel } from './artist.mapper.js';
import type { LocalizedArtist } from './artists.repository.js';

const ID = '0193f000-0000-7000-8000-000000000001';
const date = new Date('2026-12-18T10:00:00Z');

describe('artist mapper', () => {
  it('maps an artist and keeps the locale for nested fields', () => {
    const row: LocalizedArtist = {
      id: ID,
      slug: 'johannes-vermeer',
      name: 'Ян Вермеер',
      biography: null,
      birthYear: 1632,
      deathYear: 1675,
      wikidataId: 'Q41264',
      popularity: 117,
      topRank: 26,
      composerRank: null,
      writerRank: null,
      enrichedAt: null,
      enrichClaimedUntil: null,
      enrichSkippedReason: null,
      createdAt: date,
      updatedAt: date,
    };
    expect(toArtistModel(row, 'ru')).toEqual({
      id: ID,
      slug: 'johannes-vermeer',
      name: 'Ян Вермеер',
      biography: null,
      birthYear: 1632,
      deathYear: 1675,
      wikidataId: 'Q41264',
      topRank: 26,
      locale: 'ru',
    });
  });
});
