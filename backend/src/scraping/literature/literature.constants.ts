import type {
  WorksJobData,
  WorksKind,
  WorksPageResult,
} from '../works/works-queue.js';

export const LITERATURE_SCRAPE_QUEUE = 'literature-scrape';
export const LITERATURE_SCRAPE_JOB = 'page';

/** Books in the shared works queue code. */
export const LITERATURE_WORKS: WorksKind = {
  job: LITERATURE_SCRAPE_JOB,
  prefix: 'lit',
};

/** One page of one writer's editions from one source. */
export type LiteratureScrapeJobData = WorksJobData;
export type LiteratureScrapeResult = WorksPageResult;
