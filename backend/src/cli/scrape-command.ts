import { parseArgs } from 'node:util';
import type { RankedPainter } from '../scraping/painters/painter-ranking.js';
import type { QueueRecordingsOptions } from '../scraping/recordings/recording-scraping.service.js';
import type { QueueLiteratureOptions } from '../scraping/literature/literature-scraping.service.js';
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

export const SCRAPE_COMPOSERS_USAGE = `Usage: cli scrape:composers [--limit 100] [--from-file] [--dry-run] [--force] [--wait]

Step 1 for music: makes the list of the top classical composers from Wikidata (who died by
1955, with at least 5 compositions there, ranked by Wikipedia coverage, plus the curated
composers of data/composers-extra.json), saves it to data/composers.json, and queues their
details: names, years, countries, professions, movements, portraits, sources, teachers.
  --limit, -n    composers on the list (default 100)
  --from-file    use data/composers.json instead of ranking again, with the exclude and
                 countries files applied
  --dry-run      make and save the list, queue nothing
  --force        queue again batches a previous run already did
  --wait, -w     show progress until the queue is empty
  --help, -h     show this help`;

export const SCRAPE_WRITERS_USAGE = `Usage: cli scrape:writers [--limit 300] [--from-file] [--dry-run] [--force] [--wait]

Step 1 for literature: makes the list of the world's top writers from Wikidata (writers,
novelists and poets of any language who died by 1955, with at least 3 novels or poems there,
ranked by Wikipedia coverage, plus the curated writers of data/writers-extra.json), saves it
to data/writers.json, and queues their details: names, years, countries, professions,
movements, portraits, sources.
  --limit, -n    writers on the list (default 300)
  --from-file    use data/writers.json instead of ranking again, with the exclude and
                 countries files applied
  --dry-run      make and save the list, queue nothing
  --force        queue again batches a previous run already did
  --wait, -w     show progress until the queue is empty
  --help, -h     show this help`;

/** What differs between the people commands: painters, composers, writers. */
export interface PeopleCommand {
  /** Plural: "painters". */
  noun: string;
  /** The list's file, for messages: data/painters.json. */
  file: string;
  usage: string;
  defaultLimit: number;
}

export const PAINTERS_COMMAND: PeopleCommand = {
  noun: 'painters',
  file: 'data/painters.json',
  usage: SCRAPE_PAINTERS_USAGE,
  defaultLimit: 1000,
};

export const COMPOSERS_COMMAND: PeopleCommand = {
  noun: 'composers',
  file: 'data/composers.json',
  usage: SCRAPE_COMPOSERS_USAGE,
  defaultLimit: 100,
};

export const WRITERS_COMMAND: PeopleCommand = {
  noun: 'writers',
  file: 'data/writers.json',
  usage: SCRAPE_WRITERS_USAGE,
  defaultLimit: 300,
};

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

/**
 * `scrape:painters`, and `scrape:composers` with COMPOSERS_COMMAND.
 * @returns process exit code: 0 ok, 1 failure, 2 usage error
 */
export async function runScrapePainters(
  argv: string[],
  deps: ScrapePaintersDeps,
  people: PeopleCommand = PAINTERS_COMMAND,
): Promise<number> {
  const out = deps.out ?? ((l: string) => console.log(l));
  const err = deps.err ?? ((l: string) => console.error(l));
  const usage = people.usage;
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        limit: {
          type: 'string',
          short: 'n',
          default: String(people.defaultLimit),
        },
        'from-file': { type: 'boolean' },
        'dry-run': { type: 'boolean' },
        force: { type: 'boolean' },
        wait: { type: 'boolean', short: 'w' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    err(`${(error as Error).message}\n\n${usage}`);
    return 2;
  }
  if (values.help) {
    out(usage);
    return 0;
  }
  const limit = Number(values.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 10_000) {
    err(`--limit must be a whole number from 1 to 10000\n\n${usage}`);
    return 2;
  }
  try {
    let list: RankedPainter[];
    if (values['from-file']) {
      list = (await deps.readList()).slice(0, limit);
      out(`${list.length} ${people.noun} read from ${people.file}`);
    } else {
      list = await deps.rank(limit, out);
      await deps.writeList(list);
      out(`List saved to ${people.file}`);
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

/** What step 2 queues: one person's works per source. */
interface WorksQuery {
  sources?: string[];
  /** Wikidata ids of the people; their list when empty. */
  people: string[];
  top?: number;
  /** Works per person. */
  per: number;
  force?: boolean;
}

/** What differs between the step 2 commands: paintings, recordings. */
interface WorksCommand {
  usage: string;
  /** The option naming a person, and its short form: painter/p, composer/c. */
  person: string;
  short: string;
  defaultPer: number;
  queued: string;
}

/**
 * The step 2 commands: parses the sources, people, top and limit, queues, and waits.
 * @returns process exit code: 0 ok, 1 failure, 2 usage error
 */
async function runWorksCommand(
  argv: string[],
  command: WorksCommand,
  queue: (query: WorksQuery) => Promise<number>,
  deps: Pick<ScrapeCommandDeps, 'waitForIdle' | 'out' | 'err'>,
): Promise<number> {
  const out = deps.out ?? ((l: string) => console.log(l));
  const err = deps.err ?? ((l: string) => console.error(l));
  const { usage, person } = command;
  const perOption = `per-${person}`;
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        source: { type: 'string', short: 's', multiple: true },
        [person]: { type: 'string', short: command.short, multiple: true },
        top: { type: 'string', short: 't' },
        [perOption]: {
          type: 'string',
          short: 'n',
          default: String(command.defaultPer),
        },
        force: { type: 'boolean' },
        wait: { type: 'boolean', short: 'w' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    err(`${(error as Error).message}\n\n${usage}`);
    return 2;
  }
  if (values.help) {
    out(usage);
    return 0;
  }
  const per = Number(values[perOption]);
  const people = (values[person] as string[] | undefined) ?? [];
  if (!Number.isInteger(per) || per < 1) {
    err(`--${perOption} must be a positive whole number\n\n${usage}`);
    return 2;
  }
  const top = values.top === undefined ? undefined : Number(values.top);
  if (top !== undefined && (!Number.isInteger(top) || top < 1)) {
    err(`--top must be a positive whole number\n\n${usage}`);
    return 2;
  }
  const bad = people.filter((q) => !/^Q[1-9][0-9]*$/.test(q));
  if (bad.length) {
    err(`Not a Wikidata id: ${bad.join(', ')}\n\n${usage}`);
    return 2;
  }
  try {
    const queued = await queue({
      sources: values.source as string[] | undefined,
      people,
      per,
      force: values.force as boolean | undefined,
      ...(top ? { top } : {}),
    });
    out(`${queued} ${command.queued}`);
    if (values.wait) await deps.waitForIdle((c) => out(progressLine(c)));
    return 0;
  } catch (error) {
    err((error as Error).message);
    return 1;
  }
}

/** @returns process exit code: 0 ok, 1 failure, 2 usage error */
export function runScrapePaintings(
  argv: string[],
  deps: ScrapeCommandDeps,
): Promise<number> {
  return runWorksCommand(
    argv,
    {
      usage: SCRAPE_PAINTINGS_USAGE,
      person: 'painter',
      short: 'p',
      defaultPer: 30,
      queued: 'job(s) queued (one per painter and source)',
    },
    ({ sources, people, top, per, force }) =>
      deps.queuePaintings({
        sources,
        painters: people,
        perPainter: per,
        force,
        ...(top ? { top } : {}),
      }),
    deps,
  );
}

export const SCRAPE_RECORDINGS_USAGE = `Usage: cli scrape:recordings [--source commons] [--composer Q7315] [--top 10] [--per-composer 20] [--force] [--wait]

Step 2 for music: queues each composer's recordings, public domain or CC0 only, as mp3:
Wikimedia Commons first, then the Internet Archive while more are wanted. The worker merges
them into the catalog (tracks, albums) and queues their mp3s.
  --source, -s        a source id, tried in the order given; repeat for several (default: all)
  --composer, -c      a composer's Wikidata id; repeat for several (default: the composers list)
  --top, -t           only the first N composers of the list
  --per-composer, -n  new recordings to take per composer (default 20)
  --force             queue again pages a previous run already did
  --wait, -w          show progress until the queue is empty
  --help, -h          show this help`;

export interface ScrapeRecordingsDeps extends Pick<
  ScrapeCommandDeps,
  'waitForIdle' | 'out' | 'err'
> {
  queueRecordings(options: QueueRecordingsOptions): Promise<number>;
}

/** @returns process exit code: 0 ok, 1 failure, 2 usage error */
export function runScrapeRecordings(
  argv: string[],
  deps: ScrapeRecordingsDeps,
): Promise<number> {
  return runWorksCommand(
    argv,
    {
      usage: SCRAPE_RECORDINGS_USAGE,
      person: 'composer',
      short: 'c',
      defaultPer: 20,
      queued: 'job(s) queued (one per composer; the next source follows)',
    },
    ({ sources, people, top, per, force }) =>
      deps.queueRecordings({
        sources,
        composers: people,
        perComposer: per,
        force,
        ...(top ? { top } : {}),
      }),
    deps,
  );
}

export const SCRAPE_LITERATURE_USAGE = `Usage: cli scrape:literature [--source gutenberg] [--writer Q7243] [--top 10] [--per-writer 30] [--force] [--wait]

Step 2 for literature: queues each writer's novels and poems in English, public domain only (a
translation's translators too, who must have died by 1955): books (epubs) from Project
Gutenberg (gutenberg), then English Wikisource (wikisource), then single poems' texts from
Wikisource (wikisource-poems), while more are wanted. The worker merges them into the catalog
(novels, poems, books, poem texts) and queues the epubs.
  --source, -s      a source id, tried in the order given; repeat for several (default: all)
  --writer, -a      a writer's (author's) Wikidata id; repeat for several (default: the
                    writers list)
  --top, -t         only the first N writers of the list
  --per-writer, -n  new books and poem texts to take per writer (default 30)
  --force           queue again pages a previous run already did
  --wait, -w        show progress until the queue is empty
  --help, -h        show this help`;

export interface ScrapeLiteratureDeps extends Pick<
  ScrapeCommandDeps,
  'waitForIdle' | 'out' | 'err'
> {
  queueLiterature(options: QueueLiteratureOptions): Promise<number>;
}

/** @returns process exit code: 0 ok, 1 failure, 2 usage error */
export function runScrapeLiterature(
  argv: string[],
  deps: ScrapeLiteratureDeps,
): Promise<number> {
  return runWorksCommand(
    argv,
    {
      usage: SCRAPE_LITERATURE_USAGE,
      person: 'writer',
      short: 'a',
      defaultPer: 30,
      queued: 'job(s) queued (one per writer; the next source follows)',
    },
    ({ sources, people, top, per, force }) =>
      deps.queueLiterature({
        sources,
        writers: people,
        perWriter: per,
        force,
        ...(top ? { top } : {}),
      }),
    deps,
  );
}
