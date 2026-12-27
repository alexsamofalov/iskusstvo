import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { PaintersRepository } from '../painters.repository.js';
import { WorksQueueing } from '../works/works-queue.js';
import { RECORDING_SOURCES, type RecordingSource } from './recording-source.js';
import {
  RECORDING_SCRAPE_QUEUE,
  RECORDING_WORKS,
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
export class RecordingScrapingService extends WorksQueueing {
  constructor(
    @Inject(RECORDING_SOURCES) sources: RecordingSource[],
    people: PaintersRepository,
    @InjectQueue(RECORDING_SCRAPE_QUEUE)
    queue: Queue<RecordingScrapeJobData>,
  ) {
    super({ ...RECORDING_WORKS, list: 'composers' }, sources, people, queue);
  }

  /**
   * One job per composer, for the first source; the others follow while recordings are
   * still wanted (see RecordingScrapeProcessor).
   * @returns how many jobs were added
   */
  queueRecordings({
    composers,
    perComposer,
    ...rest
  }: QueueRecordingsOptions): Promise<number> {
    return this.queueWorks({
      ...rest,
      people: composers,
      perPerson: perComposer,
    });
  }
}
