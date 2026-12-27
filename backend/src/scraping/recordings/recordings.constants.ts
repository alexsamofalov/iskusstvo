import {
  worksJobId,
  type WorksJobData,
  type WorksKind,
  type WorksPageResult,
} from '../works/works-queue.js';

export { MAX_EMPTY_PAGES } from '../works/works-queue.js';

export const RECORDING_SCRAPE_QUEUE = 'recording-scrape';
export const RECORDING_SCRAPE_JOB = 'page';

/** Recordings in the shared works queue code. */
export const RECORDING_WORKS: WorksKind = {
  job: RECORDING_SCRAPE_JOB,
  prefix: 'rec',
};

/** One page of one composer's recordings from one source. */
export type RecordingScrapeJobData = WorksJobData;
export type RecordingScrapeResult = WorksPageResult;

export const recordingJobId = (
  source: string,
  artistId: string,
  page: number,
  run?: string,
) => worksJobId('rec', source, artistId, page, run);
