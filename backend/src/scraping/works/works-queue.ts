import { WorkerHost } from '@nestjs/bullmq';
import type { Logger, OnApplicationBootstrap } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { UnrecoverableError, type Job, type Queue } from 'bullmq';
import type { Env } from '../../config/env.js';
import { fetchOrPark } from '../park-throttled.js';
import type { PaintersRepository } from '../painters.repository.js';
import type { RankList } from '../painters/painter-ingest.service.js';
import { waitForQueueIdle } from '../scraping.service.js';

/**
 * Step 2 of a person list (composers' recordings, writers' books): one job is one page of one
 * person's works from one source. While works are still wanted, a job queues the next page,
 * or, once the source has no more, the first page of the next source.
 */
export interface WorksJobData {
  source: string;
  artistId: string;
  /** The source's cursor for this page; absent for the first page. */
  cursor?: string;
  /** How many more works to take for this person. */
  remaining: number;
  /** The sources to try next, in order, while works are still wanted. */
  nextSources?: string[];
  /** How often the job was parked while its source blocked us (capped). */
  throttledDelays?: number;
  /** Pages in a row with nothing of this person's. */
  emptyPages?: number;
}

/** A source that gives this many pages in a row with nothing of a person's has no more. */
export const MAX_EMPTY_PAGES = 5;

export interface WorksPageResult {
  ingested: number;
  created: number;
  failed: number;
  /** A next page, or the next source, was queued. */
  continued: boolean;
}

/** One page from a source: its items and the cursor of the next page, if any. */
export interface WorksPage<Item> {
  items: Item[];
  next?: string;
}

/** BullMQ job ids can't hold ":"; a run tag lets a forced re-run add the same pages again. */
export const worksJobId = (
  prefix: string,
  source: string,
  artistId: string,
  page: number,
  run = 'r0',
) => `${prefix}_${source}_${artistId}_${run}_p${page}`;

/** What a kind of works tells the shared queue code. */
export interface WorksKind {
  /** The BullMQ job name. */
  job: string;
  /** Job id prefix: rec, lit. */
  prefix: string;
}

/**
 * Takes one page of a person's works from one source and merges each into the catalog; a work
 * that fails to merge is logged and skipped, a failing source request fails the job (BullMQ
 * retries it). Only new works use up `remaining`: a re-run, or a work two sources have,
 * doesn't. A subclass says how to find the person, fetch a page and merge an item.
 */
export abstract class WorksPageProcessor<Person extends { slug: string }, Item>
  extends WorkerHost
  implements OnApplicationBootstrap
{
  protected abstract readonly logger: Logger;

  protected constructor(
    private readonly kind: WorksKind,
    private readonly sourceIds: () => string[],
    private readonly worksQueue: Queue<WorksJobData>,
    private readonly config: ConfigService<Env, true>,
  ) {
    super();
  }

  onApplicationBootstrap(): void {
    this.worker.concurrency = this.config.get('SCRAPE_WORKER_CONCURRENCY', {
      infer: true,
    });
  }

  /** The person with whatever the sources need; undefined when they are gone. */
  protected abstract person(artistId: string): Promise<Person | undefined>;
  protected abstract fetchPage(
    source: string,
    person: Person,
    cursor?: string,
  ): Promise<WorksPage<Item>>;
  protected abstract ingestItem(
    person: Person,
    item: Item,
  ): Promise<{ created: boolean }>;
  /** How a failed item is named in the log: its external id. */
  protected abstract itemLabel(item: Item): string;

  async process(
    job: Job<WorksJobData>,
    token?: string,
  ): Promise<WorksPageResult> {
    const { source, artistId, remaining, nextSources = [] } = job.data;
    if (!this.sourceIds().includes(source))
      throw new UnrecoverableError(`Unknown source "${source}"`);
    const person = await this.person(artistId);
    const result: WorksPageResult = {
      ingested: 0,
      created: 0,
      failed: 0,
      continued: false,
    };
    if (!person || remaining <= 0) return result;

    const page = await fetchOrPark(
      job,
      token,
      () => this.fetchPage(source, person, job.data.cursor),
      (error) =>
        this.logger.log(`${source} ${person.slug}: ${error.message}; parked`),
    );
    for (const item of page.items.slice(0, remaining)) {
      try {
        const r = await this.ingestItem(person, item);
        result.ingested++;
        if (r.created) result.created++;
      } catch (error) {
        result.failed++;
        this.logger.warn(
          `${source} ${this.itemLabel(item)} (${person.slug}): ${(error as Error).message}`,
        );
      }
    }

    const left = remaining - result.created;
    const run = /_(r[^_]+)_p\d+$/.exec(job.id ?? '')?.[1];
    // A page can be empty when every item on it is someone else's (another Bach, a sermon by
    // a Pastor Weber): go on, but not through a whole search of an everyday word.
    const emptyPages =
      page.items.length > 0 ? 0 : (job.data.emptyPages ?? 0) + 1;
    const { job: name, prefix } = this.kind;
    if (left > 0 && page.next && emptyPages < MAX_EMPTY_PAGES) {
      const pageNo = Number(/_p(\d+)$/.exec(job.id ?? '')?.[1] ?? 0) + 1;
      await this.worksQueue.add(
        name,
        {
          ...job.data,
          cursor: page.next,
          remaining: left,
          throttledDelays: 0,
          emptyPages,
        },
        { jobId: worksJobId(prefix, source, artistId, pageNo, run) },
      );
      result.continued = true;
    } else if (left > 0 && nextSources.length > 0) {
      const [next, ...rest] = nextSources;
      await this.worksQueue.add(
        name,
        { source: next!, artistId, remaining: left, nextSources: rest },
        { jobId: worksJobId(prefix, next!, artistId, 0, run) },
      );
      result.continued = true;
    }
    this.logger.log(
      `${source} ${person.slug}: ${result.ingested} merged (${result.created} new), ${result.failed} failed${result.continued ? ', more queued' : ''}`,
    );
    return result;
  }
}

export interface QueueWorksOptions {
  /** Source ids, tried in this order; every registered source when empty. */
  sources?: string[];
  /** Person Wikidata ids; the ranked people of the list when empty. */
  people?: string[];
  /** Only the first N people of the list. */
  top?: number;
  perPerson: number;
  /** Queue the pages again even if a previous run did them. */
  force?: boolean;
}

/** Queues step 2 of a person list: one job per person, for the first source. */
export abstract class WorksQueueing {
  protected constructor(
    private readonly kind: WorksKind & { list: RankList },
    private readonly sources: { id: string }[],
    private readonly peopleRepo: PaintersRepository,
    private readonly worksQueue: Queue<WorksJobData>,
  ) {}

  sourceIds(): string[] {
    return this.sources.map((s) => s.id);
  }

  /** @returns how many jobs were added */
  protected async queueWorks(options: QueueWorksOptions): Promise<number> {
    const unknown = (options.sources ?? []).filter(
      (id) => !this.sourceIds().includes(id),
    );
    if (unknown.length)
      throw new Error(
        `Unknown source(s): ${unknown.join(', ')}; known: ${this.sourceIds().join(', ')}`,
      );
    const [first, ...nextSources] = options.sources?.length
      ? options.sources
      : this.sourceIds();
    if (!first) return 0;
    const artistIds = await this.peopleRepo.painterIds(
      options.people,
      options.top,
      this.kind.list,
    );
    const run = options.force ? `r${Date.now().toString(36)}` : undefined;
    const jobs = artistIds.map((artistId) => ({
      name: this.kind.job,
      data: {
        source: first,
        artistId,
        remaining: options.perPerson,
        nextSources,
      },
      opts: {
        jobId: worksJobId(this.kind.prefix, first, artistId, 0, run),
      },
    }));
    if (jobs.length) await this.worksQueue.addBulk(jobs);
    return jobs.length;
  }

  waitForIdle(
    onProgress: (counts: Record<string, number>) => void,
    pollMs = 5000,
  ): Promise<void> {
    return waitForQueueIdle(this.worksQueue, onProgress, pollMs);
  }
}
