export const RECORDING_SCRAPE_QUEUE = 'recording-scrape';
export const RECORDING_SCRAPE_JOB = 'page';

/** One page of one composer's recordings from one source. */
export interface RecordingScrapeJobData {
  source: string;
  artistId: string;
  /** The source's cursor for this page; absent for the first page. */
  cursor?: string;
  /** How many more recordings to take for this composer. */
  remaining: number;
  /** The sources to try next, in order, while recordings are still wanted. */
  nextSources?: string[];
  /** How often the job was parked while its source blocked us (capped). */
  throttledDelays?: number;
  /** Pages in a row with no recording of this composer's music. */
  emptyPages?: number;
}

/** A source that gives this many pages in a row with nothing of a composer's has no more. */
export const MAX_EMPTY_PAGES = 5;

export interface RecordingScrapeResult {
  ingested: number;
  created: number;
  failed: number;
  /** A next page, or the next source, was queued. */
  continued: boolean;
}

/** BullMQ job ids can't hold ":"; a run tag lets a forced re-run add the same pages again. */
export const recordingJobId = (
  source: string,
  artistId: string,
  page: number,
  run = 'r0',
) => `rec_${source}_${artistId}_${run}_p${page}`;
