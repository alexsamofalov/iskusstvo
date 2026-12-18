import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createServer, type Server } from 'node:http';
import type { Env } from '../config/env.js';
import { ImageImportProcessor } from '../images/image-import.processor.js';
import { DependencyChecks, type DependencyName } from './dependency-checks.js';

const DEPENDENCIES: DependencyName[] = ['postgres', 'redis', 's3'];

/**
 * The worker has no HTTP server of its own, so probes get a tiny one:
 * GET /health/live  → 200 while the process runs
 * GET /health/ready → 200 while the BullMQ worker is consuming and its dependencies answer
 */
@Injectable()
export class WorkerHealthServer
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(WorkerHealthServer.name);
  private server?: Server;

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly deps: DependencyChecks,
    private readonly processor: ImageImportProcessor,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const port = this.config.get('WORKER_HEALTH_PORT', { infer: true });
    this.server = createServer((req, res) => {
      void this.handle(req.url ?? '').then(({ status, body }) => {
        res
          .writeHead(status, { 'content-type': 'application/json' })
          .end(JSON.stringify(body));
      });
    });
    await new Promise<void>((resolve) => this.server!.listen(port, resolve));
    this.logger.log(`Health endpoints on :${port}/health/{live,ready}`);
  }

  async handle(url: string): Promise<{ status: number; body: unknown }> {
    if (url === '/health/live') return { status: 200, body: { status: 'ok' } };
    if (url !== '/health/ready')
      return { status: 404, body: { status: 'not found' } };

    const results: Record<string, string> = {
      worker: this.processor.worker?.isRunning() ? 'up' : 'down: not consuming',
    };
    await Promise.all(
      DEPENDENCIES.map(async (name) => {
        results[name] = await this.deps.run(name).then(
          () => 'up',
          (error: Error) => `down: ${error.message}`,
        );
      }),
    );
    const ok = Object.values(results).every((r) => r === 'up');
    return {
      status: ok ? 200 : 503,
      body: { status: ok ? 'ok' : 'error', details: results },
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await new Promise<void>((resolve) =>
      this.server ? this.server.close(() => resolve()) : resolve(),
    );
  }
}
