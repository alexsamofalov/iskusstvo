import { InjectQueue, Processor } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import type { Env } from '../../config/env.js';
import { PaintersRepository } from '../painters.repository.js';
import { WorksPageProcessor } from '../works/works-queue.js';
import { LiteratureIngestService } from './literature-ingest.service.js';
import {
  LITERATURE_SOURCES,
  type LiteratureSource,
  type ScrapedEdition,
  type WriterRef,
} from './literature-source.js';
import { WriterWorks } from './writer-works.js';
import {
  LITERATURE_SCRAPE_QUEUE,
  LITERATURE_WORKS,
  type LiteratureScrapeJobData,
} from './literature.constants.js';

/**
 * Takes one page of a writer's English editions from one source and merges each into the
 * catalog, then queues the next page or source: see WorksPageProcessor.
 */
@Processor(LITERATURE_SCRAPE_QUEUE)
export class LiteratureScrapeProcessor extends WorksPageProcessor<
  WriterRef,
  ScrapedEdition
> {
  protected readonly logger = new Logger(LiteratureScrapeProcessor.name);

  constructor(
    @Inject(LITERATURE_SOURCES) private readonly sources: LiteratureSource[],
    private readonly people: PaintersRepository,
    private readonly ingest: LiteratureIngestService,
    private readonly works: WriterWorks,
    @InjectQueue(LITERATURE_SCRAPE_QUEUE)
    queue: Queue<LiteratureScrapeJobData>,
    config: ConfigService<Env, true>,
  ) {
    super(LITERATURE_WORKS, () => sources.map((s) => s.id), queue, config);
  }

  /**
   * The writer with the languages they wrote in: those recorded, else Wikidata's, which are
   * then recorded.
   */
  protected async person(artistId: string): Promise<WriterRef | undefined> {
    const [writer, codes] = await Promise.all([
      this.people.painterRef(artistId),
      this.people.languagesOf(artistId),
    ]);
    if (!writer) return undefined;
    if (codes.length || !writer.wikidataId)
      return {
        ...writer,
        languages: codes.map((code) => ({ code, name: '' })),
      };
    const languages = await this.works.languagesOf(writer.wikidataId);
    await this.ingest.saveLanguages(artistId, languages);
    return { ...writer, languages };
  }

  protected fetchPage(source: string, writer: WriterRef, cursor?: string) {
    return this.sources
      .find((s) => s.id === source)!
      .editionsBy(writer, cursor);
  }

  protected ingestItem(writer: WriterRef, edition: ScrapedEdition) {
    return this.ingest.ingest(writer, edition);
  }

  protected itemLabel(edition: ScrapedEdition): string {
    return edition.record.externalId;
  }
}
