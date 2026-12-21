import { parseArgs } from 'node:util';
import type { RankedPainter } from '../scraping/painters/painter-ranking.js';
import type { QueuePaintingsOptions } from '../scraping/scraping.service.js';

export const SCRAPE_PAINTERS_USAGE = `Usage: cli scrape:painters [--limit 1000] [--from-file] [--dry-run] [--force] [--wait]

Step 1: makes the list of the world's top painters from Wikidata (ranked by Wikipedia
coverage, with places for every region and the curated painters of data/painters-extra.json),
saves it to data/painters.json, and queues their details: names, years, countries,
professions, movements, portraits, sources, teachers and influences.
  --limit, -n    painters on the list (default 1000)
  --from-file    use data/painters.json instead of ranking again, with the exclude and
                 countries files applied
  --dry-run      make and save the list, queue nothing
  --force        queue again batches a previous run already did
  --wait, -w     show progress until the queue is empty
  --help, -h     show this help`;

export interface ScrapePaintersDeps {
  rank(
    limit: number,
    progress: (line: string) => void,
  ): Promise<RankedPainter[]>;
  readList(): Promise<RankedPainter[]>;
  writeList(list: RankedPainter[]): Promise<void>;
  summarize(list: readonly RankedPainter[]): string[];
  queuePainters(
    list: readonly RankedPainter[],
    force: boolean,
  ): Promise<number>;
  waitForIdle(
    onProgress: (counts: Record<string, number>) => void,
  ): Promise<void>;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

/** @returns process exit code: 0 ok, 1 failure, 2 usage error */
export async function runScrapePainters(
  argv: string[],
  deps: ScrapePaintersDeps,
): Promise<number> {
  const out = deps.out ?? ((l: string) => console.log(l));
  const err = deps.err ?? ((l: string) => console.error(l));
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        limit: { type: 'string', short: 'n', default: '1000' },
        'from-file': { type: 'boolean' },
        'dry-run': { type: 'boolean' },
        force: { type: 'boolean' },
        wait: { type: 'boolean', short: 'w' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    err(`${(error as Error).message}\n\n${SCRAPE_PAINTERS_USAGE}`);
    return 2;
  }
  if (values.help) {
    out(SCRAPE_PAINTERS_USAGE);
    return 0;
  }
  const limit = Number(values.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 10_000) {
    err(
      `--limit must be a whole number from 1 to 10000\n\n${SCRAPE_PAINTERS_USAGE}`,
    );
    return 2;
  }
  try {
    let list: RankedPainter[];
    if (values['from-file']) {
      list = (await deps.readList()).slice(0, limit);
      out(`${list.length} painters read from data/painters.json`);
    } else {
      list = await deps.rank(limit, out);
      await deps.writeList(list);
      out('List saved to data/painters.json');
    }
    for (const line of deps.summarize(list)) out(line);
    if (values['dry-run']) return 0;
    const batches = await deps.queuePainters(list, values.force ?? false);
    out(
      `${batches} batch job(s) queued, then one job for teachers and influences`,
    );
    if (values.wait) await deps.waitForIdle((c) => out(progressLine(c)));
    return 0;
  } catch (error) {
    err((error as Error).message);
    return 1;
  }
}

const progressLine = (c: Record<string, number>) =>
  `waiting ${(c.waiting ?? 0) + (c['waiting-children'] ?? 0)}  delayed ${c.delayed ?? 0}  active ${c.active ?? 0}  done ${c.completed ?? 0}  failed ${c.failed ?? 0}`;

export const SCRAPE_PAINTINGS_USAGE = `Usage: cli scrape:paintings [--source met] [--painter Q5582] [--top 100] [--per-painter 30] [--force] [--wait]

Step 2: queues each painter's paintings from every source (or the ones named). The worker
fetches them page by page, merges them into the catalog and queues their images.
  --source, -s       a source id; repeat for several (default: all)
  --painter, -p      a painter's Wikidata id; repeat for several (default: the painters list)
  --top, -t          only the first N painters of the list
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
        top: { type: 'string', short: 't' },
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
  const top = values.top === undefined ? undefined : Number(values.top);
  if (top !== undefined && (!Number.isInteger(top) || top < 1)) {
    err(`--top must be a positive whole number\n\n${SCRAPE_PAINTINGS_USAGE}`);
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
      ...(top ? { top } : {}),
    });
    out(`${queued} job(s) queued (one per painter and source)`);
    if (values.wait) await deps.waitForIdle((c) => out(progressLine(c)));
    return 0;
  } catch (error) {
    err((error as Error).message);
    return 1;
  }
}
