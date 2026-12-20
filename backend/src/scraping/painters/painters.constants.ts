import type { PainterRank } from './painter-ingest.service.js';

export const PAINTER_SCRAPE_QUEUE = 'painter-scrape';
export const PAINTER_FLOW = 'painter-scrape-flow';
/** Details of up to 50 painters (one wbgetentities call). */
export const PAINTER_BATCH_JOB = 'batch';
/** After every batch: teachers and influences between the painters we now have. */
export const PAINTER_RELATIONS_JOB = 'relations';

export interface PainterBatchJobData {
  painters: (PainterRank & { qid: string })[];
}

export interface PainterRelationsJobData {
  qids: string[];
}
