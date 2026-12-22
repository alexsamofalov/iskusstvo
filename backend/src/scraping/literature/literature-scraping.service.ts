import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { PaintersRepository } from '../painters.repository.js';
import { WorksQueueing } from '../works/works-queue.js';
import {
  LITERATURE_SOURCES,
  type LiteratureSource,
} from './literature-source.js';
import {
  LITERATURE_SCRAPE_QUEUE,
  LITERATURE_WORKS,
  type LiteratureScrapeJobData,
} from './literature.constants.js';

export interface QueueLiteratureOptions {
  /** Source ids, tried in this order; every registered source when empty. */
  sources?: string[];
  /** Writer Wikidata ids; the ranked writers when empty. */
  writers?: string[];
  /** Only the first N writers of the list. */
  top?: number;
  perWriter: number;
  /** Queue the pages again even if a previous run did them. */
  force?: boolean;
}

/** Queues step 2 for literature: each writer's English editions. Used by the CLI. */
@Injectable()
export class LiteratureScrapingService extends WorksQueueing {
  constructor(
    @Inject(LITERATURE_SOURCES) sources: LiteratureSource[],
    people: PaintersRepository,
    @InjectQueue(LITERATURE_SCRAPE_QUEUE)
    queue: Queue<LiteratureScrapeJobData>,
  ) {
    super({ ...LITERATURE_WORKS, list: 'writers' }, sources, people, queue);
  }

  /** One job per writer, for the first source; the others follow while books are wanted. */
  queueLiterature({
    writers,
    perWriter,
    ...rest
  }: QueueLiteratureOptions): Promise<number> {
    return this.queueWorks({ ...rest, people: writers, perPerson: perWriter });
  }
}
