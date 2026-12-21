import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DelayedError, UnrecoverableError, type Job, type Queue } from 'bullmq';
import type { Env } from '../config/env.js';
import { PaintingIngestService } from './ingest/painting-ingest.service.js';
import { PaintersRepository } from './painters.repository.js';
import { SourceThrottledError } from './source-http.js';
import { PAINTING_SOURCES, type PaintingSource } from './painting-source.js';
import type { ScrapedPainting } from './scraped.js';
import { WikidataClient } from './wikidata/wikidata.client.js';
import { MUSEUM_ID_PROPERTIES } from './wikidata/vocabulary.js';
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
/** How often a job may be parked while its source blocks us: 16 × 15 min = 4 hours. */
export const MAX_THROTTLED_DELAYS = 16;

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
    private readonly wikidata: WikidataClient,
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
    token?: string,
  ): Promise<PaintingScrapeResult> {
    const { source: sourceId, artistId, remaining } = job.data;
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

    const page = await this.pageOf(job, token, source, painter);
    const items = await this.withWikidataIds(
      sourceId,
      page.items.slice(0, remaining),
    );
    for (const item of items) {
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

  /**
   * The page, or the job parked until the source lets us in again: a block isn't the job's
   * fault, so it doesn't use up an attempt (capped, then it fails as usual).
   */
  private async pageOf(
    job: Job<PaintingScrapeJobData>,
    token: string | undefined,
    source: PaintingSource,
    painter: NonNullable<Awaited<ReturnType<PaintersRepository['painterRef']>>>,
  ) {
    try {
      return await source.paintingsBy(painter, job.data.cursor);
    } catch (error) {
      const delays = job.data.throttledDelays ?? 0;
      if (
        !(error instanceof SourceThrottledError) ||
        !token ||
        delays >= MAX_THROTTLED_DELAYS
      )
        throw error;
      await job.updateData({ ...job.data, throttledDelays: delays + 1 });
      await job.moveToDelayed(Date.now() + error.retryAfterMs, token);
      this.logger.log(`${source.id} ${painter.slug}: ${error.message}; parked`);
      throw new DelayedError();
    }
  }

  /**
   * A museum's records that don't name their Wikidata item get it from Wikidata: by the
   * museum's own id where Wikidata keeps one (P4610 for the Art Institute…), else by inventory
   * number in that museum. The painting then merges with the item's record whichever source
   * comes first. Without an answer, the records go in as they are.
   */
  private async withWikidataIds(
    sourceId: string,
    items: ScrapedPainting[],
  ): Promise<ScrapedPainting[]> {
    const property = (MUSEUM_ID_PROPERTIES as Record<string, string>)[sourceId];
    if (!property || items.every((i) => i.wikidataId)) return items;
    try {
      const byId = await this.wikidata.itemsByExternalId(
        property,
        items.filter((i) => !i.wikidataId).map((i) => i.record.externalId),
      );
      let linked = items.map((i) => {
        const wikidataId = i.wikidataId ?? byId.get(i.record.externalId);
        return wikidataId ? { ...i, wikidataId } : i;
      });
      const museum = linked.find((i) => i.museum?.wikidataId)?.museum
        ?.wikidataId;
      const numbers = linked
        .filter((i) => !i.wikidataId && i.inventoryNumber)
        .map((i) => i.inventoryNumber!);
      if (museum && numbers.length) {
        const byNumber = await this.wikidata.itemsByInventoryNumber(
          museum,
          numbers,
        );
        linked = linked.map((i) => {
          const wikidataId =
            i.wikidataId ??
            (i.inventoryNumber && byNumber.get(i.inventoryNumber));
          return wikidataId ? { ...i, wikidataId } : i;
        });
      }
      return linked;
    } catch (error) {
      this.logger.warn(
        `${sourceId}: no Wikidata ids for this page: ${(error as Error).message}`,
      );
      return items;
    }
  }
}
