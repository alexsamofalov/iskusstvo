import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RankList } from './painter-ingest.service.js';
import {
  withFixes,
  type CountryOverride,
  type CuratedPainter,
  type ExcludedPainter,
  type RankedPainter,
} from './painter-ranking.js';

/** backend/data: the curated additions (committed) and the last list made (a snapshot). */
const DATA = join(process.cwd(), 'data');

/** A hand-kept file of data/, or nothing when it is missing. */
async function readOptional<T>(file: string): Promise<T[]> {
  return existsSync(file)
    ? (JSON.parse(await readFile(file, 'utf8')) as T[])
    : [];
}

/**
 * The files of one ranked list (painters, composers) in data/: `<list>.json`, the list made
 * last, and the hand-kept `<list>-extra.json`, `<list>-exclude.json` and
 * `<list>-countries.json`.
 */
export function listFiles(list: RankList) {
  const files = {
    list: join(DATA, `${list}.json`),
    extra: join(DATA, `${list}-extra.json`),
    exclude: join(DATA, `${list}-exclude.json`),
    countries: join(DATA, `${list}-countries.json`),
  };
  const readCurated = () => readOptional<CuratedPainter>(files.extra);
  const readExcluded = () => readOptional<ExcludedPainter>(files.exclude);
  const readCountries = () => readOptional<CountryOverride>(files.countries);
  const readList = async (): Promise<RankedPainter[]> =>
    JSON.parse(await readFile(files.list, 'utf8')) as RankedPainter[];
  return {
    files,
    readCurated,
    readExcluded,
    readCountries,
    readList,
    /**
     * The saved list with today's hand-kept files applied (exclusions, countries), ranks
     * renumbered: corrections without ranking again.
     */
    readFixedList: async (): Promise<RankedPainter[]> => {
      const fixed = withFixes(await readList(), await readCurated(), {
        excluded: await readExcluded(),
        countries: await readCountries(),
      });
      return fixed.map((p, i) => ({ ...p, rank: i + 1 }));
    },
    writeList: async (ranked: RankedPainter[]): Promise<void> => {
      // One person per line: reviewable as a diff.
      const lines = ranked.map((p) => `  ${JSON.stringify(p)}`);
      await writeFile(files.list, `[\n${lines.join(',\n')}\n]\n`);
    },
  };
}

const painters = listFiles('painters');
export const LIST_FILE = painters.files.list;
export const EXTRA_FILE = painters.files.extra;
export const EXCLUDE_FILE = painters.files.exclude;
export const COUNTRIES_FILE = painters.files.countries;
export const {
  readCurated,
  readExcluded,
  readCountries,
  readList,
  readFixedList,
  writeList,
} = painters;

/** People per region, most first, and the ten most common countries. */
export function summarize(
  list: readonly RankedPainter[],
  noun = 'painters',
): string[] {
  const count = (key: (p: RankedPainter) => string) => {
    const m = new Map<string, number>();
    for (const p of list) m.set(key(p), (m.get(key(p)) ?? 0) + 1);
    return [...m.entries()].toSorted((a, b) => b[1] - a[1]);
  };
  const reasons = count((p) => p.reason)
    .map(([r, n]) => `${r} ${n}`)
    .join(', ');
  return [
    `${list.length} ${noun} (${reasons})`,
    'By region:',
    ...count((p) => p.region).map(([r, n]) => `  ${r.padEnd(26)} ${n}`),
    'Most common countries:',
    ...count((p) => p.iso ?? '??')
      .slice(0, 10)
      .map(([c, n]) => `  ${c.padEnd(26)} ${n}`),
  ];
}
