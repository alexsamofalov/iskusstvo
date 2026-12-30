import {
  READING_TIME_USAGE,
  runReadingTimeCommand,
} from './reading-time-command.js';

describe('books:reading-time', () => {
  const run = async (argv: string[]) => {
    const out: string[] = [];
    const err: string[] = [];
    const countStored = vi.fn(
      async (
        _o: { all: boolean },
        progress: (d: number, t: number) => void,
      ) => {
        for (let d = 1; d <= 250; d++) progress(d, 250);
        return { documents: 250, unreadable: 2, books: 248 };
      },
    );
    const code = await runReadingTimeCommand(argv, {
      countStored,
      out: (l) => out.push(l),
      err: (l) => err.push(l),
    });
    return { code, out, err, countStored };
  };

  it('counts the files without a count, with progress and totals', async () => {
    const { code, out, countStored } = await run([]);
    expect(code).toBe(0);
    expect(countStored).toHaveBeenCalledWith(
      { all: false },
      expect.any(Function),
    );
    expect(out).toEqual([
      '100/250 files',
      '200/250 files',
      '250/250 files',
      '250 file(s) read, 2 unreadable; 248 book(s) got a new reading time',
    ]);
  });

  it('counts every file again with --all', async () => {
    const { countStored } = await run(['--all']);
    expect(countStored).toHaveBeenCalledWith(
      { all: true },
      expect.any(Function),
    );
  });

  it('shows the help', async () => {
    const { code, out, countStored } = await run(['-h']);
    expect(code).toBe(0);
    expect(out).toEqual([READING_TIME_USAGE]);
    expect(countStored).not.toHaveBeenCalled();
  });

  it('refuses an unknown option', async () => {
    const { code, err } = await run(['--fast']);
    expect(code).toBe(2);
    expect(err[0]).toMatch(/fast/);
  });
});
