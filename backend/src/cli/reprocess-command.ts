import { parseArgs } from 'node:util';

export interface ReprocessCommandDeps {
  reprocessWiderThan(width: number): Promise<{ found: number; queued: number }>;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

export const REPROCESS_USAGE = `Usage: cli images:reprocess [--wider-than <px>]

Queues every ready image to be made again from its stored original (no new download), for the
worker to do in the background. Its current files stay live until the new ones are stored.
  --wider-than <px>  only images whose original is wider than this (default 0: all)
  --help, -h         show this help`;

/**
 * `images:reprocess`
 * @returns process exit code: 0 when queued, 2 on usage errors
 */
export async function runReprocessCommand(
  argv: string[],
  deps: ReprocessCommandDeps,
): Promise<number> {
  const out = deps.out ?? ((line: string) => console.log(line));
  const err = deps.err ?? ((line: string) => console.error(line));
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        'wider-than': { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
      allowPositionals: false,
    });
  } catch (error) {
    err(`${(error as Error).message}\n\n${REPROCESS_USAGE}`);
    return 2;
  }
  if (parsed.values.help) {
    out(REPROCESS_USAGE);
    return 0;
  }
  const raw = parsed.values['wider-than'] ?? '0';
  if (!/^\d{1,5}$/.test(raw)) {
    err(`--wider-than must be a whole number of pixels\n\n${REPROCESS_USAGE}`);
    return 2;
  }
  const { found, queued } = await deps.reprocessWiderThan(Number(raw));
  out(
    `${found} image(s) to reprocess: ${queued} queued, ${found - queued} already in the queue`,
  );
  return 0;
}
