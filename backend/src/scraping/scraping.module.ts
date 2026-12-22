import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AudioModule } from '../audio/audio.module.js';
import { ImagesModule } from '../images/images.module.js';
import { UploadsWorkerModule } from '../uploads/uploads.module.js';
import { PaintingIngestService } from './ingest/painting-ingest.service.js';
import { TermsWriter } from './ingest/terms.writer.js';
import { PaintersRepository } from './painters.repository.js';
import { PAINTING_SOURCES, type PaintingSource } from './painting-source.js';
import { PaintingScrapeProcessor } from './painting-scrape.processor.js';
import { PAINTING_SCRAPE_QUEUE } from './scraping.constants.js';
import { ScrapingService } from './scraping.service.js';
import { SourceHttp } from './source-http.js';
import { SOURCE_CLASSES } from './sources/index.js';
import { NgaIndexStore, RedisNgaIndexStore } from './sources/nga-index.js';
import { PainterDetailsService } from './painters/painter-details.service.js';
import { PainterIngestService } from './painters/painter-ingest.service.js';
import { PainterRanking } from './painters/painter-ranking.js';
import { PainterScrapeProcessor } from './painters/painter-scrape.processor.js';
import {
  PAINTER_FLOW,
  PAINTER_SCRAPE_QUEUE,
} from './painters/painters.constants.js';
import { WikidataClient } from './wikidata/wikidata.client.js';
import { CatalogLocales } from './catalog-locales.js';
import { RecordingIngestService } from './recordings/recording-ingest.service.js';
import { RecordingScrapeProcessor } from './recordings/recording-scrape.processor.js';
import { RecordingRecheckService } from './recordings/recording-recheck.service.js';
import { RecordingScrapingService } from './recordings/recording-scraping.service.js';
import {
  RECORDING_SOURCES,
  type RecordingSource,
} from './recordings/recording-source.js';
import { RECORDING_SCRAPE_QUEUE } from './recordings/recordings.constants.js';
import { RECORDING_SOURCE_CLASSES } from './recordings/sources/index.js';
import { LiteratureIngestService } from './literature/literature-ingest.service.js';
import { LiteratureScrapeProcessor } from './literature/literature-scrape.processor.js';
import { LiteratureScrapingService } from './literature/literature-scraping.service.js';
import {
  LITERATURE_SOURCES,
  type LiteratureSource,
} from './literature/literature-source.js';
import { LITERATURE_SCRAPE_QUEUE } from './literature/literature.constants.js';
import {
  GutenbergIndexStore,
  RedisGutenbergIndexStore,
} from './literature/sources/gutenberg-index.js';
import { LITERATURE_SOURCE_CLASSES } from './literature/sources/index.js';
import { WikisourcePages } from './literature/sources/wikisource-pages.js';
import { WriterWorks } from './literature/writer-works.js';
import { DocumentModule } from '../documents/document.module.js';

const DAY_S = 24 * 60 * 60;

/** Producer side: the sources, the queue and the service the CLI uses. */
@Module({
  imports: [
    UploadsWorkerModule,
    AudioModule, // the recheck deletes mp3s
    BullModule.registerQueue({
      name: PAINTER_SCRAPE_QUEUE,
      defaultJobOptions: {
        removeOnComplete: { age: 7 * DAY_S },
        removeOnFail: { age: 30 * DAY_S },
      },
    }),
    BullModule.registerFlowProducer({ name: PAINTER_FLOW }),
    BullModule.registerQueue({
      name: RECORDING_SCRAPE_QUEUE,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 60_000 },
        removeOnComplete: { age: 7 * DAY_S },
        removeOnFail: { age: 30 * DAY_S },
      },
    }),
    BullModule.registerQueue({
      name: LITERATURE_SCRAPE_QUEUE,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 60_000 },
        removeOnComplete: { age: 7 * DAY_S },
        removeOnFail: { age: 30 * DAY_S },
      },
    }),
    BullModule.registerQueue({
      name: PAINTING_SCRAPE_QUEUE,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 60_000 },
        removeOnComplete: { age: 7 * DAY_S },
        removeOnFail: { age: 30 * DAY_S },
      },
    }),
  ],
  providers: [
    SourceHttp,
    WikidataClient,
    CatalogLocales,
    PainterRanking,
    PaintersRepository,
    ScrapingService,
    { provide: NgaIndexStore, useClass: RedisNgaIndexStore },
    ...SOURCE_CLASSES,
    {
      provide: PAINTING_SOURCES,
      inject: SOURCE_CLASSES,
      useFactory: (...sources: PaintingSource[]) => sources,
    },
    ...RECORDING_SOURCE_CLASSES,
    {
      provide: RECORDING_SOURCES,
      inject: RECORDING_SOURCE_CLASSES,
      useFactory: (...sources: RecordingSource[]) => sources,
    },
    RecordingScrapingService,
    RecordingRecheckService,
    WriterWorks,
    { provide: GutenbergIndexStore, useClass: RedisGutenbergIndexStore },
    WikisourcePages,
    ...LITERATURE_SOURCE_CLASSES,
    {
      provide: LITERATURE_SOURCES,
      inject: LITERATURE_SOURCE_CLASSES,
      useFactory: (...sources: LiteratureSource[]) => sources,
    },
    LiteratureScrapingService,
  ],
  exports: [
    LiteratureScrapingService,
    LITERATURE_SOURCES,
    WriterWorks,
    ScrapingService,
    RecordingScrapingService,
    RecordingRecheckService,
    RECORDING_SOURCES,
    PainterRanking,
    WikidataClient,
    CatalogLocales,
    PaintersRepository,
    SourceHttp,
    PAINTING_SOURCES,
    BullModule,
  ],
})
export class ScrapingModule {}

/** Consumers: only loaded by the worker process. */
@Module({
  imports: [ScrapingModule, ImagesModule, AudioModule, DocumentModule],
  providers: [
    LiteratureIngestService,
    LiteratureScrapeProcessor,
    RecordingIngestService,
    RecordingScrapeProcessor,
    TermsWriter,
    PaintingIngestService,
    PaintingScrapeProcessor,
    PainterDetailsService,
    PainterIngestService,
    PainterScrapeProcessor,
  ],
  exports: [
    PaintingIngestService,
    PainterIngestService,
    RecordingIngestService,
    TermsWriter,
  ],
})
export class ScrapingWorkerModule {}
