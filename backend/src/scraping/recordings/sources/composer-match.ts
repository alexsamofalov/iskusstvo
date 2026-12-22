import type { Localized } from '../../scraped.js';
import type { ComposerRef } from '../recording-source.js';
import { fold, surnames } from './titles.js';

/** Words between given names and surname that are no names: Christoph Willibald von Gluck. */
const PARTICLES = /^(von|van|de|der|den|di|da|del|du|la|le|y|e)$/;
const ROMAN = /^(i{1,3}|iv)$/;
/** What tells Johann Strauss I from his son, beside the numeral. */
const ELDER = ['vater', 'father', 'senior', 'elder', 'sr'];
const YOUNGER = ['sohn', 'junior', 'younger', 'jr'];

/**
 * Words a title carries when it is music: forms, instruments, catalogue numbers, record
 * labels of the 78 rpm era. A title that names a composer only by surname needs one, so
 * "Victoria Park fountain" or "Preacher Adam Edwards" don't pass for Victoria's or Adam's music.
 */
export const MUSIC_WORDS = new RegExp(
  '(?<![a-z])(' +
    [
      'symphon\\w*',
      'sinfon\\w*',
      'sonat\\w*',
      'concert\\w*',
      'konzert\\w*',
      'concerto',
      'opera',
      'oper',
      'operett\\w*',
      'aria',
      'arie',
      'arien',
      'overture',
      'ouverture',
      'quartet\\w*',
      'quatuor',
      'quintet\\w*',
      'trio',
      'mass',
      'messe',
      'missa',
      'requiem',
      'prelud\\w*',
      'fugue',
      'fuge',
      'fuga',
      'nocturne\\w*',
      'notturno',
      'waltz\\w*',
      'walzer',
      'valse\\w*',
      'etude\\w*',
      'mazurka\\w*',
      'polonaise\\w*',
      'polka\\w*',
      'lied',
      'lieder',
      'chanson\\w*',
      'serenad\\w*',
      'serenata',
      'suite',
      'variation\\w*',
      'cantata\\w*',
      'kantate\\w*',
      'cantate',
      'oratori\\w*',
      'motet\\w*',
      'madrigal\\w*',
      'ballet\\w*',
      'marche',
      'marsch',
      'marcia',
      'rhapsod\\w*',
      'fantasi\\w*',
      'scherzo',
      'minuet\\w*',
      'menuett\\w*',
      'rondo',
      'toccata',
      'partita',
      'piano',
      'klavier',
      'violin\\w*',
      'violon\\w*',
      'cello',
      'organ',
      'orgel',
      'orchest\\w*',
      'philharmon\\w*',
      'choir',
      'chorus',
      'chor',
      'choral\\w*',
      'opus',
      'op\\.?\\s?\\d+',
      'bwv',
      'hwv',
      'kv?\\.?\\s?\\d+',
      'rv\\s?\\d+',
      'classique',
      'classical',
      'klassik',
      'musopen',
      '78rpm',
      'gramophone',
      'grammophon',
      'victor',
      'columbia',
      'odeon',
      'polydor',
      'parlophon\\w*',
      'pathe',
      'hmv',
      'decca',
      'brunswick',
      'acte',
      'akt',
      'atto',
      // who plays or sings it, and how it was recorded
      'plays|played|performs|performed|performance|sings|singt|sung',
      'cond|conducted|conductor|dirige|tenor|soprano|mezzo|baritone',
      'bariton|contralto|fonotipia|cetra|master\\W+s voice|v-?disc',
      'victrola|zonophone|electrola|telefunken|gramophon\\w*',
      // forms a title gives without a catalogue number, and the most recorded operas
      'canon|ave maria|bolero|humoresque\\w*|arabesque\\w*',
      'gymnop\\w*|dance\\w*|danse\\w*|danza\\w*|tanz\\w*',
      'romance\\w*|romanze|caprice\\w*|capriccio|ballade\\w*',
      'barcarolle|berceuse|impromptu\\w*|intermezzo|chaconne',
      'lamento|meditation|meditacion|medley|sketches|faun\\w*',
      'sonnambula|traviata|barbiere|cavalleria|carmen|pagliacci',
      'allegro|adagio|andante|largo|presto|vivace|moderato|voluntary',
      'coro|chant|voix|orgue|emi',
    ].join('|') +
    ')(?![a-z])',
);

/** Not music, whatever else the title says. */
export const NOT_MUSIC =
  /(?<![a-z])(remix\w*|interview\w*|podcast\w*|lecture\w*|episode\w*|audiobook\w*|librivox|biography|jazz|show\s*#?\d|sermon\w*|preacher|pastor|bible|monologue\w*|field ?recording\w*|construction|soundscape\w*|ambien\w*|street|station|youtube|dj)(?![a-z])/;

const latinNames = (names: Localized) =>
  Object.values(names).filter(
    (n): n is string => !!n && /\p{Script=Latin}/u.test(n),
  );

/** "Johann Christian Bach" → given names johann, christian; initials "jc". */
function nameParts(names: Localized) {
  const given = new Set<string>();
  const initials = new Set<string>();
  const words = new Set<string>();
  for (const name of latinNames(names)) {
    const parts = fold(name)
      .split(/[\s-]+/)
      .filter(Boolean);
    const numeral = parts.at(-1)?.match(ROMAN)?.[0];
    if (numeral) {
      parts.pop();
      for (const w of numeral === 'i' ? ELDER : YOUNGER) words.add(w);
      words.add(numeral);
    }
    const first = parts
      .slice(0, -1)
      .filter((p) => !PARTICLES.test(p))
      .map((p) => p.replace(/\.$/, ''));
    for (const p of first) if (p.length >= 3) given.add(p);
    if (first.length >= 2) initials.add(first.map((p) => p[0]).join(''));
  }
  return { given, initials, words };
}

const word = (w: string) => new RegExp(`(?<![a-z])${w}(?![a-z])`);
/** Initials set off as initials: "J.S. Bach", "JS Bach", "Bach, J. S.". */
const initialsRe = (letters: string, surname: string) => {
  const spaced = letters
    .split('')
    .map((l) => `${l}\\.?`)
    .join('[\\s.]*');
  return new RegExp(
    `(?<![a-z])(${spaced}[\\s._-]*${surname}|${surname}[\\s,]+${spaced}(?![a-z]))`,
  );
};

/**
 * How surely a text names this person rather than a namesake: one point per given name it
 * holds (a long one also run together, "RichardStrauss", or by its first four letters,
 * "Gioacchino" for Gioachino), two for their initials, one for Sohn, Vater, I or II.
 */
export function nameEvidence(text: string, names: Localized): number {
  const folded = fold(text);
  const { given, initials, words } = nameParts(names);
  const family = surnames({ names } as ComposerRef).map(fold);
  let score = 0;
  for (const g of given)
    if (
      g.length >= 5
        ? // run together (RichardStrauss), or spelled otherwise (Gioacchino)
          folded.includes(g) ||
          new RegExp(`(?<![a-z])${g.slice(0, 4)}`).test(folded)
        : word(g).test(folded)
    )
      score++;
  for (const letters of initials)
    if (family.some((s) => initialsRe(letters, s).test(folded))) score += 2;
  for (const w of words) if (word(w).test(folded)) score++;
  return score;
}

/**
 * Whether a recording's title (and credits) names this composer's music. The surname must be
 * in it, and nothing that says it is not music. Among composers who share the surname, the
 * one it names best wins, and with no given name at all the most famous; a title that names
 * the composer by surname alone must also read as music (MUSIC_WORDS).
 */
export function namesTheComposer(text: string, composer: ComposerRef): boolean {
  const folded = fold(text);
  const family = surnames(composer).map(fold);
  if (!family.some((s) => folded.includes(s))) return false;
  if (NOT_MUSIC.test(folded)) return false;
  const own = nameEvidence(text, composer.names);
  const rank = composer.rank ?? Infinity;
  for (const other of composer.namesakes ?? []) {
    const theirs = nameEvidence(text, other.names);
    if (theirs > own) return false;
    if (theirs === own && (other.rank ?? Infinity) < rank) return false;
  }
  return own > 0 || MUSIC_WORDS.test(folded);
}

/** The ranked composers who share a surname with this one, for namesTheComposer. */
export function namesakesOf(
  composer: { artistId: string; names: Localized },
  ranked: readonly {
    artistId: string;
    names: Localized;
    rank: number | null;
  }[],
): ComposerRef['namesakes'] {
  const family = new Set(surnames(composer as ComposerRef).map(fold));
  return ranked
    .filter((r) => r.artistId !== composer.artistId)
    .filter((r) => surnames(r as ComposerRef).some((s) => family.has(fold(s))))
    .map(({ artistId, names, rank }) => ({ artistId, names, rank }));
}
