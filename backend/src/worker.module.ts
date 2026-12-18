import { Module } from '@nestjs/common';
import { CoreModule } from './core.module.js';
import { DependencyChecks } from './health/dependency-checks.js';
import { WorkerHealthServer } from './health/worker-health.server.js';
import { ImagesModule, ImagesWorkerModule } from './images/images.module.js';

/** Background worker process: queue consumers and schedulers; only a tiny health port, no API. */
@Module({
  imports: [CoreModule, ImagesModule, ImagesWorkerModule],
  providers: [DependencyChecks, WorkerHealthServer],
})
export class WorkerModule {}
