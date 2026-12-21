import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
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

const DAY_S = 24 * 60 * 60;

/** Producer side: the sources, the queue and the service the CLI uses. */
@Module({
  imports: [
    UploadsWorkerModule,
    BullModule.registerQueue({
      name: PAINTER_SCRAPE_QUEUE,
      defaultJobOptions: {
        removeOnComplete: { age: 7 * DAY_S },
        removeOnFail: { age: 30 * DAY_S },
      },
    }),
    BullModule.registerFlowProducer({ name: PAINTER_FLOW }),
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
  ],
  exports: [
    ScrapingService,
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
  imports: [ScrapingModule, ImagesModule],
  providers: [
    TermsWriter,
    PaintingIngestService,
    PaintingScrapeProcessor,
    PainterDetailsService,
    PainterIngestService,
    PainterScrapeProcessor,
  ],
  exports: [PaintingIngestService, PainterIngestService, TermsWriter],
})
export class ScrapingWorkerModule {}
