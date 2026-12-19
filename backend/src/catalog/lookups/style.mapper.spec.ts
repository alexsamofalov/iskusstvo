import { toStyleModel } from './style.mapper.js';

describe('style mapper', () => {
  it('keeps the locale on a style for its nested art types', () => {
    expect(
      toStyleModel({ slug: 'baroque', names: { en: 'Baroque' } }, 'ru'),
    ).toEqual({ slug: 'baroque', name: 'Baroque', locale: 'ru' });
  });
});
