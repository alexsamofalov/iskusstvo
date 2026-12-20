import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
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
  /** Painter Wikidata ids; every painter with one when empty. */
  painters?: string[];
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
  ) {}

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
    const artistIds = await this.painters.painterIds(options.painters);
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

  /** Waits until the queue has nothing waiting, delayed or running. */
  async waitForIdle(
    onProgress: (counts: Record<string, number>) => void,
    pollMs = 5000,
  ): Promise<void> {
    for (;;) {
      const counts = await this.queue.getJobCounts(
        'waiting',
        'delayed',
        'active',
        'completed',
        'failed',
      );
      onProgress(counts);
      if (!counts.waiting && !counts.delayed && !counts.active) return;
      await new Promise((r) => setTimeout(r, pollMs));
    }
  }
}
