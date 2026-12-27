import { parseArgs } from 'node:util';
import {
  PICTURE_KINDS,
  type PictureKind,
  type PicturesOptions,
  type PicturesReport,
} from '../scraping/pictures/pictures.service.js';

export interface PicturesCommandDeps {
  fill(options: PicturesOptions): Promise<PicturesReport>;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

export const PICTURES_USAGE = `Usage: cli scrape:pictures [--kind novel|poem|book|artist] [--limit N]

Gives novels, poems, books and artists (composers, painters, writers) that have no picture one
from Wikimedia: their own Wikidata image, else one of a work's editions', else the main image
of their English Wikipedia article. Public domain and CC0 files only. A book takes its work's
picture. The images are queued for the worker like any import.
  --kind, -k   only these; repeat for several (default: all)
  --limit, -n  only the first N items of each kind (a trial run)
  --help, -h   show this help`;

/**
 * `scrape:pictures`
 * @returns process exit code: 0 when done, 2 on usage errors
 */
export async function runPicturesCommand(
  argv: string[],
  deps: PicturesCommandDeps,
): Promise<number> {
  const out = deps.out ?? ((line: string) => console.log(line));
  const err = deps.err ?? ((line: string) => console.error(line));
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        kind: { type: 'string', short: 'k', multiple: true },
        limit: { type: 'string', short: 'n' },
        help: { type: 'boolean', short: 'h' },
      },
      allowPositionals: false,
    });
  } catch (error) {
    err(`${(error as Error).message}\n\n${PICTURES_USAGE}`);
    return 2;
  }
  if (parsed.values.help) {
    out(PICTURES_USAGE);
    return 0;
  }
  const kinds = parsed.values.kind ?? [];
  const unknown = kinds.find((k) => !PICTURE_KINDS.includes(k as PictureKind));
  if (unknown) {
    err(`Unknown kind "${unknown}"\n\n${PICTURES_USAGE}`);
    return 2;
  }
  const limit =
    parsed.values.limit === undefined ? undefined : Number(parsed.values.limit);
  if (limit !== undefined && !(Number.isInteger(limit) && limit > 0)) {
    err(`--limit must be a positive whole number\n\n${PICTURES_USAGE}`);
    return 2;
  }
  let shown = '';
  const report = await deps.fill({
    kinds: kinds as PictureKind[],
    ...(limit ? { limit } : {}),
    onProgress: (kind, done, total) => {
      const step = `${kind} ${Math.floor((done / Math.max(total, 1)) * 10)}`;
      if (step !== shown) {
        shown = step;
        out(`${kind}: ${done}/${total}`);
      }
    },
  });
  for (const [kind, r] of Object.entries(report))
    out(`${kind}: ${r.found} of ${r.missing} without a picture got one`);
  return 0;
}
