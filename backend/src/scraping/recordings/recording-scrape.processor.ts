import { InjectQueue, Processor } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import type { Env } from '../../config/env.js';
import { PaintersRepository } from '../painters.repository.js';
import { WorksPageProcessor } from '../works/works-queue.js';
import { RecordingIngestService } from './recording-ingest.service.js';
import {
  RECORDING_SOURCES,
  type ComposerRef,
  type RecordingSource,
  type ScrapedRecording,
} from './recording-source.js';
import { namesakesOf } from './sources/composer-match.js';
import {
  RECORDING_SCRAPE_QUEUE,
  RECORDING_WORKS,
  type RecordingScrapeJobData,
} from './recordings.constants.js';

/**
 * Takes one page of a composer's recordings from one source and merges each into the catalog,
 * then queues the next page or source (Commons first, the Internet Archive after): see
 * WorksPageProcessor.
 */
@Processor(RECORDING_SCRAPE_QUEUE)
export class RecordingScrapeProcessor extends WorksPageProcessor<
  ComposerRef,
  ScrapedRecording
> {
  protected readonly logger = new Logger(RecordingScrapeProcessor.name);

  constructor(
    @Inject(RECORDING_SOURCES) private readonly sources: RecordingSource[],
    private readonly people: PaintersRepository,
    private readonly ingest: RecordingIngestService,
    @InjectQueue(RECORDING_SCRAPE_QUEUE)
    queue: Queue<RecordingScrapeJobData>,
    config: ConfigService<Env, true>,
  ) {
    super(RECORDING_WORKS, () => sources.map((s) => s.id), queue, config);
  }

  /** The composer with their place on the list and their namesakes, for the sources. */
  protected async person(artistId: string): Promise<ComposerRef | undefined> {
    const [composer, ranked] = await Promise.all([
      this.people.painterRef(artistId),
      this.people.rankedPeople('composers'),
    ]);
    if (!composer) return undefined;
    return {
      ...composer,
      rank: ranked.find((r) => r.artistId === composer.artistId)?.rank ?? null,
      namesakes: namesakesOf(composer, ranked),
    };
  }

  protected fetchPage(source: string, composer: ComposerRef, cursor?: string) {
    return this.sources
      .find((s) => s.id === source)!
      .recordingsBy(composer, cursor);
  }

  protected ingestItem(composer: ComposerRef, item: ScrapedRecording) {
    return this.ingest.ingest(composer, item);
  }

  protected itemLabel(item: ScrapedRecording): string {
    return item.record.externalId;
  }
}
