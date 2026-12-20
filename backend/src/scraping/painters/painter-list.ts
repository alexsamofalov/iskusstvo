import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CuratedPainter, RankedPainter } from './painter-ranking.js';

/** backend/data: the curated additions (committed) and the last list made (a snapshot). */
const DATA = join(process.cwd(), 'data');
export const LIST_FILE = join(DATA, 'painters.json');
export const EXTRA_FILE = join(DATA, 'painters-extra.json');

export async function readCurated(): Promise<CuratedPainter[]> {
  return existsSync(EXTRA_FILE)
    ? (JSON.parse(await readFile(EXTRA_FILE, 'utf8')) as CuratedPainter[])
    : [];
}

export async function readList(): Promise<RankedPainter[]> {
  return JSON.parse(await readFile(LIST_FILE, 'utf8')) as RankedPainter[];
}

export async function writeList(list: RankedPainter[]): Promise<void> {
  // One painter per line: reviewable as a diff.
  const lines = list.map((p) => `  ${JSON.stringify(p)}`);
  await writeFile(LIST_FILE, `[\n${lines.join(',\n')}\n]\n`);
}

/** Painters per region, most first, and the ten most common countries. */
export function summarize(list: readonly RankedPainter[]): string[] {
  const count = (key: (p: RankedPainter) => string) => {
    const m = new Map<string, number>();
    for (const p of list) m.set(key(p), (m.get(key(p)) ?? 0) + 1);
    return [...m.entries()].toSorted((a, b) => b[1] - a[1]);
  };
  const reasons = count((p) => p.reason)
    .map(([r, n]) => `${r} ${n}`)
    .join(', ');
  return [
    `${list.length} painters (${reasons})`,
    'By region:',
    ...count((p) => p.region).map(([r, n]) => `  ${r.padEnd(26)} ${n}`),
    'Most common countries:',
    ...count((p) => p.iso ?? '??')
      .slice(0, 10)
      .map(([c, n]) => `  ${c.padEnd(26)} ${n}`),
  ];
}
