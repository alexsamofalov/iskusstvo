import { InjectFlowProducer, InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import type { FlowProducer, Queue } from 'bullmq';
import type { RankedPainter } from './painters/painter-ranking.js';
import type { RankList } from './painters/painter-ingest.service.js';
import {
  PAINTER_BATCH_JOB,
  PAINTER_FLOW,
  PAINTER_RELATIONS_JOB,
  PAINTER_SCRAPE_QUEUE,
} from './painters/painters.constants.js';
import { WIKIBASE_BATCH } from './wikidata/wikidata.client.js';
import { PaintersRepository } from './painters.repository.js';
import { PAINTING_SOURCES, type PaintingSource } from './painting-source.js';
import {
  PAINTING_SCRAPE_JOB,
  PAINTING_SCRAPE_QUEUE,
  paintingJobId,
  type PaintingScrapeJobData,
} from './scraping.constants.js';

export interface QueuePaintingsOptions {
  /** Source ids; all registered sources when empty. */
  sources?: string[];
  /** Painter Wikidata ids; the ranked painters when empty. */
  painters?: string[];
  /** Only the first N painters of the list. */
  top?: number;
  perPainter: number;
  /** Queue the pages again even if a previous run did them. */
  force?: boolean;
}

/** Queues scraping work; the worker does it. Used by the CLI. */
@Injectable()
export class ScrapingService {
  constructor(
    @Inject(PAINTING_SOURCES) private readonly sources: PaintingSource[],
    private readonly painters: PaintersRepository,
    @InjectQueue(PAINTING_SCRAPE_QUEUE)
    private readonly queue: Queue<PaintingScrapeJobData>,
    @InjectQueue(PAINTER_SCRAPE_QUEUE)
    private readonly painterQueue: Queue,
    @InjectFlowProducer(PAINTER_FLOW)
    private readonly flow: FlowProducer,
  ) {}

  /**
   * Step 1: one job per 50 painters fetches and merges their details; a last job, once they are
   * all done (failed ones too), links teachers and influences.
   */
  async queuePainters(
    list: readonly RankedPainter[],
    force = false,
    rankList: RankList = 'painters',
  ): Promise<number> {
    // Painter jobs keep their ids of before there were other lists.
    const run =
      (rankList === 'painters' ? '' : `${rankList}-`) +
      (force ? Date.now().toString(36) : 'r0');
    const batches: RankedPainter[][] = [];
    for (let i = 0; i < list.length; i += WIKIBASE_BATCH)
      batches.push(list.slice(i, i + WIKIBASE_BATCH));
    await this.flow.add({
      name: PAINTER_RELATIONS_JOB,
      queueName: PAINTER_SCRAPE_QUEUE,
      data: { qids: list.map((p) => p.qid) },
      opts: { jobId: `relations_${run}_${list.length}_${list[0]?.qid ?? ''}` },
      children: batches.map((batch, i) => ({
        name: PAINTER_BATCH_JOB,
        queueName: PAINTER_SCRAPE_QUEUE,
        data: {
          painters: batch.map((p) => ({
            qid: p.qid,
            rank: p.rank,
            popularity: p.sitelinks,
            ...(rankList === 'painters' ? {} : { list: rankList }),
            ...(p.iso ? { iso: p.iso } : {}),
          })),
        },
        opts: {
          // First and last painter and size: a shorter list that starts the same (a test
          // run of the top 6) must not pass for this batch, done.
          jobId: `batch_${run}_${i}_${batch.length}_${batch[0]!.qid}_${batch.at(-1)!.qid}`,
          ignoreDependencyOnFailure: true,
          attempts: 3,
          backoff: { type: 'exponential', delay: 60_000 },
        },
      })),
    });
    return batches.length;
  }

  sourceIds(): string[] {
    return this.sources.map((s) => s.id);
  }

  /** @returns how many first-page jobs were added (one per painter and source) */
  async queuePaintings(options: QueuePaintingsOptions): Promise<number> {
    const unknown = (options.sources ?? []).filter(
      (id) => !this.sources.some((s) => s.id === id),
    );
    if (unknown.length)
      throw new Error(
        `Unknown source(s): ${unknown.join(', ')}; known: ${this.sourceIds().join(', ')}`,
      );
    const sources = options.sources?.length
      ? options.sources
      : this.sourceIds();
    const artistIds = await this.painters.painterIds(
      options.painters,
      options.top,
    );
    const run = options.force ? `r${Date.now().toString(36)}` : undefined;
    const jobs = artistIds.flatMap((artistId) =>
      sources.map((source) => ({
        name: PAINTING_SCRAPE_JOB,
        data: { source, artistId, remaining: options.perPainter },
        opts: { jobId: paintingJobId(source, artistId, 0, run) },
      })),
    );
    if (jobs.length) await this.queue.addBulk(jobs);
    return jobs.length;
  }

  /** Waits until the queue (paintings, or painters) has nothing waiting, delayed or running. */
  waitForIdle(
    onProgress: (counts: Record<string, number>) => void,
    pollMs = 5000,
    which: 'paintings' | 'painters' = 'paintings',
  ): Promise<void> {
    return waitForQueueIdle(
      which === 'painters' ? this.painterQueue : this.queue,
      onProgress,
      pollMs,
    );
  }
}

/** Polls a queue until it has nothing waiting, delayed or running, reporting its counts. */
export async function waitForQueueIdle(
  queue: Queue,
  onProgress: (counts: Record<string, number>) => void,
  pollMs = 5000,
): Promise<void> {
  for (;;) {
    const counts = await queue.getJobCounts(
      'waiting-children',
      'waiting',
      'delayed',
      'active',
      'completed',
      'failed',
    );
    onProgress(counts);
    if (
      !counts.waiting &&
      !counts.delayed &&
      !counts.active &&
      !counts['waiting-children']
    )
      return;
    await new Promise((r) => setTimeout(r, pollMs));
  }
}
