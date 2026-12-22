import { describe, expect, it, vi } from 'vitest';
import { PICTURES_USAGE, runPicturesCommand } from './pictures-command.js';

describe('scrape:pictures', () => {
  it('fills the kinds asked, reporting progress and what was found', async () => {
    const lines: string[] = [];
    const fill = vi.fn(async (o) => {
      o.onProgress?.('novel', 50, 100);
      o.onProgress?.('novel', 55, 100);
      o.onProgress?.('novel', 100, 100);
      return { novel: { missing: 100, found: 60 } };
    });
    expect(
      await runPicturesCommand(['-k', 'novel', '--kind', 'book', '-n', '5'], {
        fill,
        out: (l) => lines.push(l),
      }),
    ).toBe(0);
    expect(fill).toHaveBeenCalledWith(
      expect.objectContaining({ kinds: ['novel', 'book'], limit: 5 }),
    );
    expect(lines).toEqual([
      'novel: 50/100',
      'novel: 100/100',
      'novel: 60 of 100 without a picture got one',
    ]);
  });

  it('fills everything by default', async () => {
    const fill = vi.fn().mockResolvedValue({});
    await runPicturesCommand([], { fill, out: () => {} });
    expect(fill).toHaveBeenCalledWith(expect.objectContaining({ kinds: [] }));
    expect(fill.mock.calls[0]![0]).not.toHaveProperty('limit');
  });

  it('shows help, and rejects a bad kind, limit or option', async () => {
    const out: string[] = [];
    const err: string[] = [];
    const fill = vi.fn();
    const run = (argv: string[]) =>
      runPicturesCommand(argv, {
        fill,
        out: (l) => out.push(l),
        err: (l) => err.push(l),
      });
    expect(await run(['-h'])).toBe(0);
    expect(out).toEqual([PICTURES_USAGE]);
    expect(await run(['--kind', 'opera'])).toBe(2);
    expect(err.at(-1)).toMatch(/^Unknown kind "opera"/);
    expect(await run(['--limit', '0'])).toBe(2);
    expect(await run(['--limit', 'x'])).toBe(2);
    expect(err.at(-1)).toMatch(/^--limit must be/);
    expect(await run(['--wat'])).toBe(2);
    expect(fill).not.toHaveBeenCalled();
  });
});
