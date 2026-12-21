import { Module } from '@nestjs/common';
import { AudioModule, AudioWorkerModule } from './audio/audio.module.js';
import { CoreModule } from './core.module.js';
import {
  DocumentModule,
  DocumentWorkerModule,
} from './documents/document.module.js';
import { DependencyChecks } from './health/dependency-checks.js';
import { WorkerHealthServer } from './health/worker-health.server.js';
import { ImagesModule, ImagesWorkerModule } from './images/images.module.js';
import { ScrapingWorkerModule } from './scraping/scraping.module.js';

/** Background worker process: queue consumers and schedulers; only a tiny health port, no API. */
@Module({
  imports: [
    CoreModule,
    ImagesModule,
    ImagesWorkerModule,
    AudioModule,
    AudioWorkerModule,
    DocumentModule,
    DocumentWorkerModule,
    ScrapingWorkerModule,
  ],
  providers: [DependencyChecks, WorkerHealthServer],
})
export class WorkerModule {}
