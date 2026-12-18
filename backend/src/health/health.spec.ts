import { ServiceUnavailableException } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { Test } from '@nestjs/testing';
import { OutboxRelay } from '@nestjs/outbox';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import type { ImageImportProcessor } from '../images/image-import.processor.js';
import { DependencyChecks, withTimeout } from './dependency-checks.js';
import { HealthController } from './health.controller.js';
import { WorkerHealthServer } from './worker-health.server.js';

function fakeDeps(
  failing: Partial<Record<'postgres' | 'redis' | 's3', string>> = {},
) {
  return {
    run: vi.fn(async (name: 'postgres' | 'redis' | 's3') => {
      if (failing[name]) throw new Error(failing[name]);
    }),
  };
}

describe('withTimeout', () => {
  it('resolves with the value when fast enough', async () => {
    await expect(withTimeout(Promise.resolve(42), 100, 'slow')).resolves.toBe(
      42,
    );
  });

  it('rejects with the message when too slow', async () => {
    await expect(
      withTimeout(new Promise(() => undefined), 10, 'postgres is slow'),
    ).rejects.toThrow('postgres is slow');
  });
});

describe('DependencyChecks', () => {
  it('runs one cheap round trip per dependency', async () => {
    const db = { execute: vi.fn().mockResolvedValue({ rows: [] }) };
    const queue = { getJobCounts: vi.fn().mockResolvedValue({ waiting: 0 }) };
    const disk = { exists: vi.fn().mockResolvedValue(false) };
    const deps = new DependencyChecks(
      db as never,
      queue as never,
      disk as never,
    );

    for (const name of ['postgres', 'redis', 's3'] as const)
      await deps.run(name);
    expect(db.execute).toHaveBeenCalledTimes(1);
    expect(queue.getJobCounts).toHaveBeenCalledWith('waiting');
    expect(disk.exists).toHaveBeenCalledWith('.health');
  });
});

describe('HealthController', () => {
  async function controller(
    deps: ReturnType<typeof fakeDeps>,
    stats: () => Promise<unknown>,
  ) {
    const moduleRef = await Test.createTestingModule({
      imports: [TerminusModule.forRoot({ logger: false })],
      controllers: [HealthController],
      providers: [
        { provide: DependencyChecks, useValue: deps },
        { provide: OutboxRelay, useValue: { stats } },
      ],
    }).compile();
    return moduleRef.get(HealthController);
  }
  const okStats = async () => ({ pending: 2, deadLetters: 0, lagMs: 15 });

  it('liveness never checks dependencies', async () => {
    const deps = fakeDeps({ postgres: 'down' });
    const ctrl = await controller(deps, okStats);
    await expect(ctrl.live()).resolves.toMatchObject({ status: 'ok' });
    await expect(ctrl.root()).resolves.toMatchObject({ status: 'ok' });
    expect(deps.run).not.toHaveBeenCalled();
  });

  it('is ready when every dependency answers, with outbox details', async () => {
    const ctrl = await controller(fakeDeps(), okStats);
    await expect(ctrl.ready()).resolves.toMatchObject({
      status: 'ok',
      info: {
        postgres: { status: 'up' },
        redis: { status: 'up' },
        s3: { status: 'up' },
        outbox: { status: 'up', pending: 2, deadLetters: 0, lagMs: 15 },
      },
    });
  });

  it('fails readiness (503) naming the dependency that is down', async () => {
    const ctrl = await controller(
      fakeDeps({ redis: 'ECONNREFUSED' }),
      async () => {
        throw new Error('outbox schema missing');
      },
    );
    const error = (await ctrl
      .ready()
      .catch((e: unknown) => e)) as ServiceUnavailableException;
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(error.getResponse()).toMatchObject({
      status: 'error',
      error: {
        redis: { status: 'down', message: 'ECONNREFUSED' },
        outbox: { status: 'down', message: 'outbox schema missing' },
      },
    });
  });
});

describe('WorkerHealthServer', () => {
  const config = { get: () => 0 } as unknown as ConfigService<Env, true>;
  const processor = (running: boolean) =>
    ({
      worker: { isRunning: () => running },
    }) as unknown as ImageImportProcessor;

  it('answers liveness without touching dependencies', async () => {
    const deps = fakeDeps();
    const server = new WorkerHealthServer(
      config,
      deps as never,
      processor(true),
    );
    await expect(server.handle('/health/live')).resolves.toEqual({
      status: 200,
      body: { status: 'ok' },
    });
    expect(deps.run).not.toHaveBeenCalled();
  });

  it('is ready when consuming and every dependency answers', async () => {
    const server = new WorkerHealthServer(
      config,
      fakeDeps() as never,
      processor(true),
    );
    await expect(server.handle('/health/ready')).resolves.toEqual({
      status: 200,
      body: {
        status: 'ok',
        details: { worker: 'up', postgres: 'up', redis: 'up', s3: 'up' },
      },
    });
  });

  it('is not ready when the worker stopped or a dependency is down', async () => {
    const server = new WorkerHealthServer(
      config,
      fakeDeps({ redis: 'ECONNREFUSED' }) as never,
      processor(false),
    );
    const { status, body } = await server.handle('/health/ready');
    expect(status).toBe(503);
    expect(body).toMatchObject({
      status: 'error',
      details: {
        worker: 'down: not consuming',
        redis: 'down: ECONNREFUSED',
        postgres: 'up',
      },
    });
  });

  it('404s anything else', async () => {
    const server = new WorkerHealthServer(
      config,
      fakeDeps() as never,
      processor(true),
    );
    await expect(server.handle('/')).resolves.toMatchObject({ status: 404 });
  });

  it('serves the endpoints over HTTP on the configured port and closes on shutdown', async () => {
    const port = 39_000 + Math.floor(Math.random() * 1000);
    const cfg = { get: () => port } as unknown as ConfigService<Env, true>;
    const server = new WorkerHealthServer(
      cfg,
      fakeDeps() as never,
      processor(true),
    );
    await server.onApplicationBootstrap();
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health/ready`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('application/json');
    } finally {
      await server.onApplicationShutdown();
    }
    await expect(
      fetch(`http://127.0.0.1:${port}/health/live`),
    ).rejects.toThrow();
  });

  it('shuts down cleanly when it never started', async () => {
    await new WorkerHealthServer(
      config,
      fakeDeps() as never,
      processor(true),
    ).onApplicationShutdown();
  });
});
