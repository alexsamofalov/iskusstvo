export const PAINTING_SCRAPE_QUEUE = 'painting-scrape';
export const PAINTING_SCRAPE_JOB = 'page';

/** One page of one painter's paintings from one source. */
export interface PaintingScrapeJobData {
  source: string;
  artistId: string;
  /** The source's cursor for this page; absent for the first page. */
  cursor?: string;
  /** How many more paintings to take for this painter from this source. */
  remaining: number;
  /** How often the job was parked while its source blocked us (capped). */
  throttledDelays?: number;
}

export interface PaintingScrapeResult {
  ingested: number;
  created: number;
  imagesQueued: number;
  failed: number;
  /** A next page was queued. */
  continued: boolean;
}

/** BullMQ job ids can't hold ":"; a run tag lets a forced re-run add the same pages again. */
export const paintingJobId = (
  source: string,
  artistId: string,
  page: number,
  run = 'r0',
) => `${source}_${artistId}_${run}_p${page}`;
