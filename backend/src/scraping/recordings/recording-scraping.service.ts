import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { PaintersRepository } from '../painters.repository.js';
import { waitForQueueIdle } from '../scraping.service.js';
import { RECORDING_SOURCES, type RecordingSource } from './recording-source.js';
import {
  RECORDING_SCRAPE_JOB,
  RECORDING_SCRAPE_QUEUE,
  recordingJobId,
  type RecordingScrapeJobData,
} from './recordings.constants.js';

export interface QueueRecordingsOptions {
  /** Source ids, tried in this order; every registered source when empty. */
  sources?: string[];
  /** Composer Wikidata ids; the ranked composers when empty. */
  composers?: string[];
  /** Only the first N composers of the list. */
  top?: number;
  perComposer: number;
  /** Queue the pages again even if a previous run did them. */
  force?: boolean;
}

/** Queues step 2 for music: each composer's recordings. Used by the CLI. */
@Injectable()
export class RecordingScrapingService {
  constructor(
    @Inject(RECORDING_SOURCES) private readonly sources: RecordingSource[],
    private readonly people: PaintersRepository,
    @InjectQueue(RECORDING_SCRAPE_QUEUE)
    private readonly queue: Queue<RecordingScrapeJobData>,
  ) {}

  sourceIds(): string[] {
    return this.sources.map((s) => s.id);
  }

  /**
   * One job per composer, for the first source; the others follow while recordings are
   * still wanted (see RecordingScrapeProcessor).
   * @returns how many jobs were added
   */
  async queueRecordings(options: QueueRecordingsOptions): Promise<number> {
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
    const artistIds = await this.people.painterIds(
      options.composers,
      options.top,
      'composers',
    );
    const run = options.force ? `r${Date.now().toString(36)}` : undefined;
    const jobs = artistIds.map((artistId) => ({
      name: RECORDING_SCRAPE_JOB,
      data: {
        source: first,
        artistId,
        remaining: options.perComposer,
        nextSources,
      },
      opts: { jobId: recordingJobId(first, artistId, 0, run) },
    }));
    if (jobs.length) await this.queue.addBulk(jobs);
    return jobs.length;
  }

  waitForIdle(
    onProgress: (counts: Record<string, number>) => void,
    pollMs = 5000,
  ): Promise<void> {
    return waitForQueueIdle(this.queue, onProgress, pollMs);
  }
}
