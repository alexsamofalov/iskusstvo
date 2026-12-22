import type { ComposerRef } from '../recording-source.js';
import { namesakesOf, namesTheComposer } from './composer-match.js';

const ranked = [
  ['Wolfgang Amadeus Mozart', 1],
  ['Johann Sebastian Bach', 3],
  ['Robert Schumann', 18],
  ['Richard Strauss', 31],
  ['Johann Strauss II', 37],
  ['Clara Schumann', 43],
  ['Carl Philipp Emanuel Bach', 54],
  ['Domenico Scarlatti', 57],
  ['Leopold Mozart', 62],
  ['Johann Christian Bach', 65],
  ['Richard Wagner', 4],
  ['Adolphe Adam', 70],
  ['Tomás Luis de Victoria', 74],
  ['Carl Maria von Weber', 40],
  ['Christoph Willibald von Gluck', 50],
  ['Alessandro Scarlatti', 79],
  ['Edward Elgar', 45],
  ['Alban Berg', 78],
  ['Johann Strauss I', 90],
  ['Pyotr Ilyich Tchaikovsky', 6],
  ['Maurice Ravel', 30],
  ['Gioachino Rossini', 20],
  ['George Frideric Handel', 11],
  ['Johann Pachelbel', 85],
  ['Antonín Dvořák', 14],
].map(([name, rank]) => ({
  artistId: String(name),
  slug: String(name).toLowerCase().replace(/\s+/g, '-'),
  wikidataId: null,
  names: { en: String(name) },
  birthYear: null,
  deathYear: null,
  sourceIds: {},
  rank: Number(rank),
}));

const composer = (name: string): ComposerRef => {
  const c = ranked.find((r) => r.names.en === name)!;
  return { ...c, namesakes: namesakesOf(c, ranked) };
};
const names = (title: string, name: string) =>
  namesTheComposer(title, composer(name));

describe('namesTheComposer', () => {
  it.each([
    ['Adolphe Adam', 'Preacher Adam Edwards - Psalm 94'],
    ['Adolphe Adam', 'Adam Air black box'],
    ['Adolphe Adam', "Adam Wallace's YouTube Monologues: 2014"],
    ['Tomás Luis de Victoria', 'Victoria Park water fountain, Gloucester'],
    ['Tomás Luis de Victoria', 'Radio Copihue 105.1 en Victoria'],
    ['Richard Wagner', 'KJV 1611 Audio Bible read by Dan Wagner'],
    ['Richard Wagner', 'Nicu Wagner'],
    ['Carl Maria von Weber', 'OSLC Sermon Pastor Weber Aug 07 2011'],
    ['Christoph Willibald von Gluck', 'Frauen Glück DJ Bundesregierung'],
    ['Christoph Willibald von Gluck', 'Hanz im Glück'],
    ['Alban Berg', 'Prenzlauer Berg, Berlin, Germany - early spring'],
    [
      'Carl Maria von Weber',
      'Charles Weber papers, Assembly Committee of California',
    ],
    [
      'Gioachino Rossini',
      'Via Gioacchino Rossini 43, Cantù, Italy - train station',
    ],
    [
      'Edward Elgar',
      '34 Elgar Rd S, Reading RG2 0BJ, UK - Construction sounds',
    ],
  ])('rejects what is not %s’s music: %s', (who, title) => {
    expect(names(title, who)).toBe(false);
  });

  it.each([
    [
      'Johann Christian Bach',
      'J.S. Bach: Goldberg Variations',
      'Johann Sebastian Bach',
    ],
    [
      'Carl Philipp Emanuel Bach',
      'Bach: Mass in B minor',
      'Johann Sebastian Bach',
    ],
    ['Leopold Mozart', 'Mozart: Symphony No. 40', 'Wolfgang Amadeus Mozart'],
    [
      'Johann Christian Bach',
      'Wanda Landowska plays Bach No. 4',
      'Johann Sebastian Bach',
    ],
    [
      'Clara Schumann',
      'Traumerei (Schumann) 78rpm georgeblood',
      'Robert Schumann',
    ],
    [
      'Johann Strauss II',
      'LauritzMelchior,RichardStrauss,Cäcilie Op45',
      'Richard Strauss',
    ],
    [
      'Johann Strauss I',
      'Johann Strauss: An der schönen blauen Donau',
      'Johann Strauss II',
    ],
  ])('leaves to the namesake: not %s but %s → %s', (wrong, title, right) => {
    expect(names(title, wrong)).toBe(false);
    expect(names(title, right)).toBe(true);
  });

  it.each([
    [
      'Johann Christian Bach',
      'Les génies du classique, volume IV no 5: J. Ch. Bach, Johann Christian Bach',
    ],
    ['Carl Philipp Emanuel Bach', 'C.P.E. Bach - Flute Concerto in D minor'],
    ['Johann Strauss I', 'Radetzky-Marsch (Johann Strauss Vater)'],
    ['Clara Schumann', 'Clara Schumann: Piano Trio in G minor'],
    ['Adolphe Adam', 'Les génies du classique volume IV no 12: Adam, Massenet'],
    ['Tomás Luis de Victoria', 'Tomás Luis de Victoria - O magnum mysterium'],
    [
      'Pyotr Ilyich Tchaikovsky',
      'Les génies du classique, volume III no 6: Tchaikovsky',
    ],
    ['Domenico Scarlatti', 'wanda landowska plays scarlatti K32 sonata'],
    ['Carl Maria von Weber', 'Oberon: Ozean, du Ungeheuer (Weber) 78rpm'],
    ['Maurice Ravel', 'Bolero (Ravel)'],
    ['Johann Pachelbel', 'Pachelbel Canon'],
    ['Antonín Dvořák', 'Dvorak New World, Allegro con fuoco'],
    ['George Frideric Handel', 'Wanda Landowska plays Handel'],
    [
      'Gioachino Rossini',
      'Tancredi Pasero, Gioacchino Rossini, Il barbiere di Siviglia, La calunnia',
    ],
  ])('keeps %s: %s', (who, title) => {
    expect(names(title, who)).toBe(true);
  });

  it('takes a jazz arrangement of a classic for jazz', () => {
    expect(
      names(
        'Humoresque (Dvorak) | jazz | music | 78-rpm | 78rpm',
        'Antonín Dvořák',
      ),
    ).toBe(false);
  });

  it('wants a music word, subject or collection when only the surname is given', () => {
    expect(
      names('Oberon: Ozean, du Ungeheuer (Weber)', 'Carl Maria von Weber'),
    ).toBe(false);
  });
});
