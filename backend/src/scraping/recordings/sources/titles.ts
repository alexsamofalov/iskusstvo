import type { PainterRef } from '../../scraped.js';

/** Text compared without case or accents: "Dvořák" and "dvorak" are the same name. */
export function fold(text: string): string {
  return text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** The composer's surname as sources write it: the last word of a name (Bach, Tchaikovsky). */
export function surnames(composer: PainterRef): string[] {
  const words = (name: string) =>
    name.split(/\s+/).filter((w) => !/^(I{1,3}|IV|Jr\.?|Sr\.?)$/.test(w));
  return [
    ...new Set(
      Object.values(composer.names)
        .filter((n): n is string => !!n && /\p{Script=Latin}/u.test(n))
        .map((n) => words(n).at(-1)!)
        .filter((w) => w && w.length > 2),
    ),
  ];
}

/**
 * A title fit to show: the composer's name dropped where it leads or ends it, set off by a
 * dash, colon or comma ("Ludwig van Beethoven - Symphony no. 5", "Marche Slave, Op. 31 –
 * Pyotr Ilyich Tchaikovsky" → "Marche Slave, Op. 31"), spaces tidied, the first letter
 * capitalized (Musopen writes titles in lower case).
 */
export function cleanTitle(title: string, composer: PainterRef): string {
  let text = title.replace(/\s+/g, ' ').trim();
  const names = [
    ...Object.values(composer.names).filter((n): n is string => !!n),
    ...surnames(composer),
  ].toSorted((a, b) => b.length - a.length);
  for (const name of names) {
    const folded = fold(name);
    if (fold(text.slice(0, name.length)) === folded) {
      const rest = text.slice(name.length);
      const after = /^\s*[-–—:,]\s*/.exec(rest);
      if (after && rest.length - after[0].length >= 3) {
        text = rest.slice(after[0].length);
        break;
      }
    }
    if (fold(text.slice(-name.length)) === folded) {
      const rest = text.slice(0, -name.length);
      const before = /\s*[-–—:,]\s*$/.exec(rest);
      if (before && rest.length - before[0].length >= 3) {
        text = rest.slice(0, -before[0].length);
        break;
      }
    }
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}
