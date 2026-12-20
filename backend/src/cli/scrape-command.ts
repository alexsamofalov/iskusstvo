import { parseArgs } from 'node:util';
import type { QueuePaintingsOptions } from '../scraping/scraping.service.js';

export const SCRAPE_PAINTINGS_USAGE = `Usage: cli scrape:paintings [--source met] [--painter Q5582] [--per-painter 30] [--force] [--wait]

Step 2: queues each painter's paintings from every source (or the ones named). The worker
fetches them page by page, merges them into the catalog and queues their images.
  --source, -s       a source id; repeat for several (default: all)
  --painter, -p      a painter's Wikidata id; repeat for several (default: every painter with one)
  --per-painter, -n  paintings to take per painter and source (default 30)
  --force            queue again pages a previous run already did
  --wait, -w         show progress until the queue is empty
  --help, -h         show this help`;

export interface ScrapeCommandDeps {
  queuePaintings(options: QueuePaintingsOptions): Promise<number>;
  waitForIdle(
    onProgress: (counts: Record<string, number>) => void,
  ): Promise<void>;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

/** @returns process exit code: 0 ok, 1 failure, 2 usage error */
export async function runScrapePaintings(
  argv: string[],
  deps: ScrapeCommandDeps,
): Promise<number> {
  const out = deps.out ?? ((l: string) => console.log(l));
  const err = deps.err ?? ((l: string) => console.error(l));
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        source: { type: 'string', short: 's', multiple: true },
        painter: { type: 'string', short: 'p', multiple: true },
        'per-painter': { type: 'string', short: 'n', default: '30' },
        force: { type: 'boolean' },
        wait: { type: 'boolean', short: 'w' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    err(`${(error as Error).message}\n\n${SCRAPE_PAINTINGS_USAGE}`);
    return 2;
  }
  if (values.help) {
    out(SCRAPE_PAINTINGS_USAGE);
    return 0;
  }
  const perPainter = Number(values['per-painter']);
  const painters = values.painter ?? [];
  if (!Number.isInteger(perPainter) || perPainter < 1) {
    err(
      `--per-painter must be a positive whole number\n\n${SCRAPE_PAINTINGS_USAGE}`,
    );
    return 2;
  }
  const bad = painters.filter((q) => !/^Q[1-9][0-9]*$/.test(q));
  if (bad.length) {
    err(`Not a Wikidata id: ${bad.join(', ')}\n\n${SCRAPE_PAINTINGS_USAGE}`);
    return 2;
  }
  try {
    const queued = await deps.queuePaintings({
      sources: values.source,
      painters,
      perPainter,
      force: values.force,
    });
    out(`${queued} job(s) queued (one per painter and source)`);
    if (values.wait)
      await deps.waitForIdle((c) =>
        out(
          `waiting ${c.waiting ?? 0}  delayed ${c.delayed ?? 0}  active ${c.active ?? 0}  done ${c.completed ?? 0}  failed ${c.failed ?? 0}`,
        ),
      );
    return 0;
  } catch (error) {
    err((error as Error).message);
    return 1;
  }
}
