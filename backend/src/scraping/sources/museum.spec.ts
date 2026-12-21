import type { PainterRef } from '../scraped.js';
import {
  dimensionsFromText,
  qidOf,
  sameArtist,
  tagKeyword,
  yearsFrom,
} from './museum.js';

const painter: PainterRef = {
  artistId: 'a',
  slug: 'vincent-van-gogh',
  wikidataId: 'Q5582',
  names: { en: 'Vincent van Gogh', ru: 'Винсент Ван Гог' },
  birthYear: 1853,
  deathYear: 1890,
  sourceIds: {},
};

describe('museum helpers', () => {
  it('reads Q-ids from Wikidata URLs', () => {
    expect(qidOf('https://www.wikidata.org/wiki/Q5582')).toBe('Q5582');
    expect(qidOf('http://www.wikidata.org/entity/Q42 ')).toBe('Q42');
    expect(qidOf('https://example.org/x')).toBeUndefined();
    expect(qidOf(null)).toBeUndefined();
  });

  it('matches the artist by Wikidata id when the museum gives one', () => {
    expect(sameArtist(painter, { qids: ['Q5582'], name: 'someone else' })).toBe(
      true,
    );
    expect(
      sameArtist(painter, {
        qids: [undefined, 'Q296'],
        name: 'Vincent van Gogh',
      }),
    ).toBe(false);
  });

  it('else by name, accents and case aside, with close birth years', () => {
    expect(sameArtist(painter, { name: 'VINCENT VAN GOGH' })).toBe(true);
    expect(
      sameArtist(
        { ...painter, names: { en: 'Édouard Manet' } },
        { name: 'Edouard Manet' },
      ),
    ).toBe(true);
    expect(
      sameArtist(painter, { name: 'Vincent van Gogh', birthYear: 1854 }),
    ).toBe(true);
    expect(
      sameArtist(painter, { name: 'Vincent van Gogh', birthYear: 1900 }),
    ).toBe(false);
    expect(sameArtist(painter, { name: 'Theo van Gogh' })).toBe(false);
    expect(sameArtist(painter, { name: null })).toBe(false);
    expect(
      sameArtist(
        { ...painter, wikidataId: null },
        { qids: ['Q1'], name: 'Vincent van Gogh' },
      ),
    ).toBe(true);
  });

  it('reads years, circa from the display date', () => {
    expect(yearsFrom(1887, 1887, '1887')).toEqual({ from: 1887, to: 1887 });
    expect(yearsFrom(1660, 1665, 'ca. 1660–65')).toEqual({
      from: 1660,
      to: 1665,
      circa: true,
    });
    expect(yearsFrom(null, 1700)).toEqual({ from: 1700, to: 1700 });
    expect(yearsFrom(0, 0)).toBeUndefined();
    expect(yearsFrom(1700, 1600)).toBeUndefined();
    expect(yearsFrom(undefined, undefined)).toBeUndefined();
  });

  it('reads centimetres from a dimensions text', () => {
    expect(dimensionsFromText('16 x 12 1/2 in. (40.6 x 31.8 cm)')).toEqual({
      heightCm: 40.6,
      widthCm: 31.8,
    });
    expect(dimensionsFromText('73 × 92 × 3 cm')).toEqual({
      heightCm: 73,
      widthCm: 92,
    });
    expect(dimensionsFromText('16 x 12 in.')).toBeUndefined();
    expect(dimensionsFromText(undefined)).toBeUndefined();
  });

  it('lower-cases Title Case tags but not names', () => {
    expect(tagKeyword('Olive Trees', 'Q1', 5)).toEqual({
      wikidataId: 'Q1',
      names: { en: 'olive trees' },
      weight: 5,
    });
    expect(tagKeyword('Virgin Mary', undefined, 5)).toEqual({
      names: { en: 'Virgin Mary' },
      weight: 5,
    });
  });
});
