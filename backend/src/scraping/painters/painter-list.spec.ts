import { vol } from './painter-list.spec-fs.js';
import {
  readCountries,
  readCurated,
  readExcluded,
  readFixedList,
  readList,
  COUNTRIES_FILE,
  EXCLUDE_FILE,
  summarize,
  writeList,
} from './painter-list.js';
import type { RankedPainter } from './painter-ranking.js';

vi.mock('node:fs', () => ({ existsSync: (p: string) => vol.has(p) }));
vi.mock('node:fs/promises', () => ({
  readFile: async (p: string) => vol.get(p),
  writeFile: async (p: string, s: string) => void vol.set(p, s),
}));

const p = (
  qid: string,
  region: RankedPainter['region'],
  iso?: string,
): RankedPainter => ({
  qid,
  name: qid,
  sitelinks: 1,
  works: 1,
  region,
  iso,
  rank: 1,
  reason: 'global',
});

describe('painter list file', () => {
  beforeEach(() => vol.clear());

  it('writes one painter per line and reads it back', async () => {
    const list = [p('Q1', 'east-asia', 'JP'), p('Q2', 'western-europe', 'FR')];
    await writeList(list);
    const [text] = [...vol.values()];
    expect(text!.split('\n')).toHaveLength(5);
    await expect(readList()).resolves.toEqual(list);
  });

  it('applies the exclude and countries files to the saved list, ranks renumbered', async () => {
    await writeList([
      p('Q1', 'unknown'),
      p('Q2', 'western-europe', 'FR'),
      p('Q3', 'unknown'),
    ]);
    vol.set(
      EXCLUDE_FILE,
      JSON.stringify([{ qid: 'Q2', name: 'Q2', reason: 'not a painter' }]),
    );
    vol.set(
      COUNTRIES_FILE,
      JSON.stringify([{ qid: 'Q3', name: 'Q3', iso: 'JP' }]),
    );
    const list = await readFixedList();
    expect(list.map((x) => [x.qid, x.rank, x.iso, x.region])).toEqual([
      ['Q1', 1, undefined, 'unknown'],
      ['Q3', 2, 'JP', 'east-asia'],
    ]);
  });

  it('reads no curated painters when the file is missing', async () => {
    await expect(readCurated()).resolves.toEqual([]);
    await expect(readExcluded()).resolves.toEqual([]);
    await expect(readCountries()).resolves.toEqual([]);
  });

  it('summarizes by reason, region and country', () => {
    const lines = summarize([
      p('Q1', 'east-asia', 'JP'),
      p('Q2', 'east-asia', 'JP'),
      p('Q3', 'unknown'),
    ]);
    expect(lines[0]).toBe('3 painters (global 3)');
    expect(lines).toContain(`  ${'east-asia'.padEnd(26)} 2`);
    expect(lines).toContain(`  ${'??'.padEnd(26)} 1`);
  });
});
