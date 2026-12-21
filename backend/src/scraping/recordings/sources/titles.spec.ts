import { tchaikovsky } from '../../../../test/helpers/source-contract.js';
import { cleanTitle, fold, surnames } from './titles.js';

describe('recording titles', () => {
  it.each([
    ['Pyotr Ilyich Tchaikovsky - Swan Lake, Op. 20', 'Swan Lake, Op. 20'],
    ['Marche Slave, Op. 31 – Pyotr Ilyich Tchaikovsky', 'Marche Slave, Op. 31'],
    ['Tchaikovsky: Ouverture 1812', 'Ouverture 1812'],
    ['symphony no. 4 in f minor', 'Symphony no. 4 in f minor'],
    ['Caruso - Tchaikovsky Pimpinella', 'Caruso - Tchaikovsky Pimpinella'],
    ['Tchaikovsky', 'Tchaikovsky'],
  ])('%s → %s', (title, clean) => {
    expect(cleanTitle(title, tchaikovsky)).toBe(clean);
  });

  it('folds case and accents, and finds Latin surnames', () => {
    expect(fold('Dvořák')).toBe('dvorak');
    expect(surnames(tchaikovsky)).toEqual(['Tchaikovsky']);
    expect(
      surnames({ ...tchaikovsky, names: { en: 'Johann Strauss II' } }),
    ).toEqual(['Strauss']);
  });
});
