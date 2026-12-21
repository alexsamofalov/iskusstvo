import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { WIKIBASE_BATCH } from '../wikidata/wikidata.client.js';
import { withCountry } from './painter-details.js';
import { PainterDetailsService } from './painter-details.service.js';
import { PainterIngestService } from './painter-ingest.service.js';
import {
  PAINTER_BATCH_JOB,
  PAINTER_RELATIONS_JOB,
  PAINTER_SCRAPE_QUEUE,
  type PainterBatchJobData,
  type PainterRelationsJobData,
} from './painters.constants.js';

/**
 * Step 1's worker: a batch job fetches up to 50 painters from Wikidata and merges them; the
 * relations job, which runs once every batch is done, links teachers and influences.
 */
@Processor(PAINTER_SCRAPE_QUEUE)
export class PainterScrapeProcessor extends WorkerHost {
  private readonly logger = new Logger(PainterScrapeProcessor.name);

  constructor(
    private readonly details: PainterDetailsService,
    private readonly ingest: PainterIngestService,
  ) {
    super();
  }

  async process(
    job: Job<PainterBatchJobData | PainterRelationsJobData>,
  ): Promise<Record<string, number>> {
    if (job.name === PAINTER_RELATIONS_JOB) {
      const { qids } = job.data as PainterRelationsJobData;
      let linked = 0;
      for (let i = 0; i < qids.length; i += WIKIBASE_BATCH) {
        const pairs = await this.details.relations(
          qids.slice(i, i + WIKIBASE_BATCH),
        );
        linked += await this.ingest.linkRelations(pairs);
      }
      this.logger.log(
        `${linked} teacher and influence links between ${qids.length} painters`,
      );
      return { linked };
    }
    if (job.name !== PAINTER_BATCH_JOB)
      throw new Error(`Unknown job "${job.name}"`);

    const { painters } = job.data as PainterBatchJobData;
    const ranks = new Map(painters.map((p) => [p.qid, p]));
    const details = await this.details.fetch(painters.map((p) => p.qid));
    const locales = await this.details.catalogLocales();
    let created = 0;
    let failed = 0;
    for (const d of details) {
      try {
        const rank = ranks.get(d.qid)!;
        const r = await this.ingest.ingest(withCountry(d, rank.iso, locales), {
          rank: rank.rank,
          list: rank.list,
          // The live count, unless Wikidata returned none.
          popularity: d.sitelinks || rank.popularity,
        });
        if (r.created) created++;
      } catch (error) {
        failed++;
        this.logger.warn(`Painter ${d.qid}: ${(error as Error).message}`);
      }
    }
    this.logger.log(
      `${details.length} painters merged (${created} new), ${failed} failed, ${painters.length - details.length} not on Wikidata`,
    );
    return { merged: details.length - failed, created, failed };
  }
}
