import { slugify } from './slug.js';

describe('slugify', () => {
  it.each([
    ['Vincent van Gogh', 'vincent-van-gogh'],
    ['Paul Cézanne', 'paul-cezanne'],
    ['Søren Ærø Łódź', 'soren-aero-lodz'],
    ['Der Kuß', 'der-kuss'],
    ['  The Night—Watch!  ', 'the-night-watch'],
  ])('%s → %s', (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });

  it('falls back when no Latin letters are left', () => {
    expect(slugify('葛飾北斎', 'q5586')).toBe('q5586');
    expect(slugify('Иван Шишкин')).toBe('');
  });

  it('caps the length without a trailing dash', () => {
    const slug = slugify('a '.repeat(100));
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith('-')).toBe(false);
  });
});
