import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UnrecoverableError, type Job, type Queue } from 'bullmq';
import type { Env } from '../config/env.js';
import { PaintingIngestService } from './ingest/painting-ingest.service.js';
import { PaintersRepository } from './painters.repository.js';
import { PAINTING_SOURCES, type PaintingSource } from './painting-source.js';
import {
  PAINTING_SCRAPE_JOB,
  PAINTING_SCRAPE_QUEUE,
  paintingJobId,
  type PaintingScrapeJobData,
  type PaintingScrapeResult,
} from './scraping.constants.js';

/**
 * Takes one page of a painter's paintings from one source, merges every painting into the
 * catalog, and queues the next page while the painter's limit isn't reached. A painting that
 * fails to merge is logged and skipped: one odd record doesn't stop the page. A failing source
 * request fails the job, and BullMQ retries it.
 */
@Processor(PAINTING_SCRAPE_QUEUE)
export class PaintingScrapeProcessor
  extends WorkerHost
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(PaintingScrapeProcessor.name);

  constructor(
    @Inject(PAINTING_SOURCES) private readonly sources: PaintingSource[],
    private readonly painters: PaintersRepository,
    private readonly ingest: PaintingIngestService,
    @InjectQueue(PAINTING_SCRAPE_QUEUE)
    private readonly queue: Queue<PaintingScrapeJobData>,
    private readonly config: ConfigService<Env, true>,
  ) {
    super();
  }

  onApplicationBootstrap(): void {
    this.worker.concurrency = this.config.get('SCRAPE_WORKER_CONCURRENCY', {
      infer: true,
    });
  }

  async process(
    job: Job<PaintingScrapeJobData>,
  ): Promise<PaintingScrapeResult> {
    const { source: sourceId, artistId, cursor, remaining } = job.data;
    const source = this.sources.find((s) => s.id === sourceId);
    if (!source) throw new UnrecoverableError(`Unknown source "${sourceId}"`);
    const painter = await this.painters.painterRef(artistId);
    const result: PaintingScrapeResult = {
      ingested: 0,
      created: 0,
      imagesQueued: 0,
      failed: 0,
      continued: false,
    };
    if (!painter || remaining <= 0) return result;

    const page = await source.paintingsBy(painter, cursor);
    for (const item of page.items.slice(0, remaining)) {
      try {
        const r = await this.ingest.ingest(painter, item, source.authoritative);
        result.ingested++;
        if (r.created) result.created++;
        if (r.imageQueued) result.imagesQueued++;
      } catch (error) {
        result.failed++;
        this.logger.warn(
          `${sourceId} ${item.record.externalId} (${painter.slug}): ${(error as Error).message}`,
        );
      }
    }

    const left = remaining - page.items.length;
    if (page.next && left > 0 && page.items.length > 0) {
      const pageNo = Number(/_p(\d+)$/.exec(job.id ?? '')?.[1] ?? 0) + 1;
      const run = /_(r[^_]+)_p\d+$/.exec(job.id ?? '')?.[1];
      await this.queue.add(
        PAINTING_SCRAPE_JOB,
        { source: sourceId, artistId, cursor: page.next, remaining: left },
        { jobId: paintingJobId(sourceId, artistId, pageNo, run) },
      );
      result.continued = true;
    }
    this.logger.log(
      `${sourceId} ${painter.slug}: ${result.ingested} merged (${result.created} new, ${result.imagesQueued} images), ${result.failed} failed${result.continued ? ', more queued' : ''}`,
    );
    return result;
  }
}
