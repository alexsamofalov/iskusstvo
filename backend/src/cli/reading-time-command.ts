import { parseArgs } from 'node:util';
import type { WordCountTotals } from '../documents/reading-time.js';

export interface ReadingTimeCommandDeps {
  countStored(
    options: { all: boolean },
    onProgress: (done: number, total: number) => void,
  ): Promise<WordCountTotals>;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

export const READING_TIME_USAGE = `Usage: cli books:reading-time [--all]

Counts the words of stored book files that have no count yet, and sets each book's reading
time from them. A new book file is counted when it is imported, so this is for files from
before, or after the counting rules change.
  --all       count every file again
  --help, -h  show this help`;

/** Progress every this many files. */
const EVERY = 100;

/**
 * `books:reading-time`
 * @returns process exit code: 0 when done, 2 on usage errors
 */
export async function runReadingTimeCommand(
  argv: string[],
  deps: ReadingTimeCommandDeps,
): Promise<number> {
  const out = deps.out ?? ((line: string) => console.log(line));
  const err = deps.err ?? ((line: string) => console.error(line));
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        all: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
      allowPositionals: false,
    });
  } catch (error) {
    err(`${(error as Error).message}\n\n${READING_TIME_USAGE}`);
    return 2;
  }
  if (parsed.values.help) {
    out(READING_TIME_USAGE);
    return 0;
  }
  const totals = await deps.countStored(
    { all: parsed.values.all ?? false },
    (done, total) => {
      if (done % EVERY === 0 || done === total) out(`${done}/${total} files`);
    },
  );
  out(
    `${totals.documents} file(s) read, ${totals.unreadable} unreadable; ` +
      `${totals.books} book(s) got a new reading time`,
  );
  return 0;
}
