import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UnrecoverableError, type Job, type Queue } from 'bullmq';
import type { Env } from '../../config/env.js';
import { fetchOrPark } from '../park-throttled.js';
import { PaintersRepository } from '../painters.repository.js';
import { RecordingIngestService } from './recording-ingest.service.js';
import {
  RECORDING_SOURCES,
  type ComposerRef,
  type RecordingSource,
} from './recording-source.js';
import { namesakesOf } from './sources/composer-match.js';
import {
  RECORDING_SCRAPE_JOB,
  RECORDING_SCRAPE_QUEUE,
  MAX_EMPTY_PAGES,
  recordingJobId,
  type RecordingScrapeJobData,
  type RecordingScrapeResult,
} from './recordings.constants.js';

/**
 * Takes one page of a composer's recordings from one source and merges each into the catalog.
 * While recordings are still wanted it queues the next page, or, once the source has no more,
 * the first page of the next source (`nextSources`): Commons first, the Internet Archive after. A
 * recording that fails to merge is logged and skipped; a failing source request fails the
 * job, and BullMQ retries it.
 */
@Processor(RECORDING_SCRAPE_QUEUE)
export class RecordingScrapeProcessor
  extends WorkerHost
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(RecordingScrapeProcessor.name);

  constructor(
    @Inject(RECORDING_SOURCES) private readonly sources: RecordingSource[],
    private readonly people: PaintersRepository,
    private readonly ingest: RecordingIngestService,
    @InjectQueue(RECORDING_SCRAPE_QUEUE)
    private readonly queue: Queue<RecordingScrapeJobData>,
    private readonly config: ConfigService<Env, true>,
  ) {
    super();
  }

  onApplicationBootstrap(): void {
    this.worker.concurrency = this.config.get('SCRAPE_WORKER_CONCURRENCY', {
      infer: true,
    });
  }

  /** The composer with their place on the list and their namesakes, for the sources. */
  private async composerRef(
    artistId: string,
  ): Promise<ComposerRef | undefined> {
    const [composer, ranked] = await Promise.all([
      this.people.painterRef(artistId),
      this.people.rankedPeople('composers'),
    ]);
    if (!composer) return undefined;
    return {
      ...composer,
      rank: ranked.find((r) => r.artistId === composer.artistId)?.rank ?? null,
      namesakes: namesakesOf(composer, ranked),
    };
  }

  async process(
    job: Job<RecordingScrapeJobData>,
    token?: string,
  ): Promise<RecordingScrapeResult> {
    const {
      source: sourceId,
      artistId,
      remaining,
      nextSources = [],
    } = job.data;
    const source = this.sources.find((s) => s.id === sourceId);
    if (!source) throw new UnrecoverableError(`Unknown source "${sourceId}"`);
    const composer = await this.composerRef(artistId);
    const result: RecordingScrapeResult = {
      ingested: 0,
      created: 0,
      failed: 0,
      continued: false,
    };
    if (!composer || remaining <= 0) return result;

    const page = await fetchOrPark(
      job,
      token,
      () => source.recordingsBy(composer, job.data.cursor),
      (error) =>
        this.logger.log(
          `${sourceId} ${composer.slug}: ${error.message}; parked`,
        ),
    );
    for (const item of page.items.slice(0, remaining)) {
      try {
        const r = await this.ingest.ingest(composer, item);
        result.ingested++;
        if (r.created) result.created++;
      } catch (error) {
        result.failed++;
        this.logger.warn(
          `${sourceId} ${item.record.externalId} (${composer.slug}): ${(error as Error).message}`,
        );
      }
    }

    // Only new tracks count: a re-run, or a file both sources have, doesn't use up the limit.
    const left = remaining - result.created;
    const run = /_(r[^_]+)_p\d+$/.exec(job.id ?? '')?.[1];
    // A page can be empty when every item on it is someone else's (another Bach, a sermon by
    // a Pastor Weber): go on, but not through a whole search of an everyday word.
    const emptyPages =
      page.items.length > 0 ? 0 : (job.data.emptyPages ?? 0) + 1;
    if (left > 0 && page.next && emptyPages < MAX_EMPTY_PAGES) {
      const pageNo = Number(/_p(\d+)$/.exec(job.id ?? '')?.[1] ?? 0) + 1;
      await this.queue.add(
        RECORDING_SCRAPE_JOB,
        {
          ...job.data,
          cursor: page.next,
          remaining: left,
          throttledDelays: 0,
          emptyPages,
        },
        { jobId: recordingJobId(sourceId, artistId, pageNo, run) },
      );
      result.continued = true;
    } else if (left > 0 && nextSources.length > 0) {
      const [next, ...rest] = nextSources;
      await this.queue.add(
        RECORDING_SCRAPE_JOB,
        { source: next!, artistId, remaining: left, nextSources: rest },
        { jobId: recordingJobId(next!, artistId, 0, run) },
      );
      result.continued = true;
    }
    this.logger.log(
      `${sourceId} ${composer.slug}: ${result.ingested} merged (${result.created} new), ${result.failed} failed${result.continued ? ', more queued' : ''}`,
    );
    return result;
  }
}
