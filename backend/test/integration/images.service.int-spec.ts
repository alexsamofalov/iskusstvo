import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UnrecoverableError, Worker } from 'bullmq';
import { eq, sql } from 'drizzle-orm';
import { redisConnectionFromUrl } from '../../src/config/redis.js';
import { CoreModule } from '../../src/core.module.js';
import { imageUploads } from '../../src/db/schema/index.js';
import {
  CLOCK,
  IMAGE_IMPORT_QUEUE,
  importDedupId,
  STALE_PENDING_MS,
  STALE_PROCESSING_MS,
} from '../../src/images/images.constants.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { ImagesRepository } from '../../src/images/images.repository.js';
import { ImagesService } from '../../src/images/images.service.js';
import { InvalidSourceUrlError } from '../../src/uploads/url-normalize.js';
import { OutboxRelay } from '@nestjs/outbox';
import {
  drainOutbox,
  getDb,
  getImportQueue,
  jobsFor,
  resetState,
  waitFor,
} from '../helpers/services.js';

const NOW = new Date('2030-01-01T12:00:00Z');

describe('ImagesService (Postgres + Redis)', () => {
  let app: INestApplicationContext;
  let service: ImagesService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule],
    })
      .overrideProvider(CLOCK)
      .useValue({ now: () => NOW })
      .compile();
    app = await moduleRef.init();
    service = app.get(ImagesService);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await resetState(app);
  });

  const rows = () => getDb(app).select().from(imageUploads);

  it('creates a pending row and one queued job', async () => {
    const result = await service.enqueueImport(
      'https://example.com/ninth-wave.jpg',
    );

    expect(result).toMatchObject({ created: true, queued: true });
    expect(result.image).toMatchObject({
      originalUrl: 'https://example.com/ninth-wave.jpg',
      status: 'pending',
      error: null,
    });
    // The job arrives through the outbox relay, after the transaction committed.
    await drainOutbox(app);
    const [job, ...more] = await jobsFor(app, result.image.id);
    expect(more).toEqual([]);
    expect(job.data).toEqual({ imageId: result.image.id });
    expect(job.opts.attempts).toBe(3);
    expect(await job.getState()).toBe('waiting');
    // BullMQ holds the dedup key for this image while the job is unfinished.
    await expect(
      getImportQueue(app).getDeduplicationJobId(importDedupId(result.image.id)),
    ).resolves.toBe(job.id);
  });

  it('deduplicates exact and normalized URLs: one row, one job', async () => {
    const first = await service.enqueueImport('https://example.com/a.jpg');
    const again = await service.enqueueImport('https://example.com/a.jpg');
    const variant = await service.enqueueImport(
      'HTTPS://Example.COM:443/a.jpg#detail',
    );

    expect(again).toMatchObject({
      created: false,
      queued: false,
      image: { id: first.image.id },
    });
    expect(variant).toMatchObject({
      created: false,
      queued: false,
      image: { id: first.image.id },
    });
    expect(await rows()).toHaveLength(1);
    await drainOutbox(app);
    expect(await getImportQueue(app).getJobCounts('waiting')).toEqual({
      waiting: 1,
    });
  });

  it('is race-safe: concurrent imports of the same URL create exactly one row', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        service.enqueueImport('https://example.com/race.jpg'),
      ),
    );
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(new Set(results.map((r) => r.image.id)).size).toBe(1);
    expect(await rows()).toHaveLength(1);
    await drainOutbox(app);
    expect(await getImportQueue(app).getJobCounts('waiting')).toEqual({
      waiting: 1,
    });
  });

  it('survives Redis being unavailable at enqueue time: the relay delivers the job later', async () => {
    // The first delivery attempt fails as if Redis were down; the row is committed anyway.
    const queueImport = vi
      .spyOn(service, 'queueImport')
      .mockRejectedValueOnce(new Error('connect ECONNREFUSED redis:6379'));

    const { image, queued } = await service.enqueueImport(
      'https://example.com/outage.jpg',
    );
    expect(queued).toBe(true);

    const [job] = await waitFor(
      async () => {
        const jobs = await jobsFor(app, image.id);
        return jobs.length > 0 ? jobs : undefined;
      },
      { what: 'the relay to retry and queue the job' },
    );
    expect(await job.getState()).toBe('waiting');
    expect(queueImport).toHaveBeenCalledTimes(2); // failed once, retried by the relay
    expect(await app.get(OutboxRelay).stats()).toMatchObject({
      deadLetters: 0,
    });
    queueImport.mockRestore();
  });

  it('rolls back row and message together when the transaction fails', async () => {
    const repo = app.get(ImagesRepository);
    const insert = repo.insertIfAbsent.bind(repo);
    vi.spyOn(repo, 'insertIfAbsent').mockImplementationOnce(async (url, tx) => {
      await insert(url, tx); // the row is written...
      throw new Error('Connection terminated unexpectedly'); // ...then the transaction fails
    });
    await expect(
      service.enqueueImport('https://example.com/rollback.jpg'),
    ).rejects.toThrow('terminated');
    expect(await rows()).toHaveLength(0);
    expect((await app.get(OutboxRelay).stats()).pending).toBe(0);
  });

  it('rejects invalid URLs without writing anything', async () => {
    await expect(
      service.enqueueImport('javascript:alert(1)'),
    ).rejects.toBeInstanceOf(InvalidSourceUrlError);
    expect(await rows()).toHaveLength(0);
  });

  describe('failed imports', () => {
    async function failJobFor(imageId: string) {
      // A real worker fails the job (once the relay has queued it), so BullMQ keeps a failed job.
      const worker = new Worker(
        IMAGE_IMPORT_QUEUE,
        async () => {
          throw new UnrecoverableError('boom');
        },
        { connection: redisConnectionFromUrl(process.env.REDIS_URL!) },
      );
      await new Promise<void>((resolve) =>
        worker.once('failed', () => resolve()),
      );
      await worker.close();
      await getDb(app)
        .update(imageUploads)
        .set({ status: 'failed', error: 'boom' })
        .where(eq(imageUploads.id, imageId));
      const [job] = await jobsFor(app, imageId);
      expect(await job.getState()).toBe('failed');
      // Finished → the dedup key is released, so a new job can be added.
      await expect(
        getImportQueue(app).getDeduplicationJobId(importDedupId(imageId)),
      ).resolves.toBeNull();
    }

    it('leaves a failed image alone without retryFailed', async () => {
      const { image } = await service.enqueueImport(
        'https://example.com/f.jpg',
      );
      await failJobFor(image.id);

      const result = await service.enqueueImport('https://example.com/f.jpg');
      expect(result).toMatchObject({
        created: false,
        queued: false,
        image: { status: 'failed' },
      });
    });

    it('retryFailed resets the row and replaces the finished job', async () => {
      const { image } = await service.enqueueImport(
        'https://example.com/f.jpg',
      );
      await failJobFor(image.id);

      const result = await service.enqueueImport('https://example.com/f.jpg', {
        retryFailed: true,
      });

      expect(result).toMatchObject({
        queued: true,
        image: { status: 'pending', error: null },
      });
      await drainOutbox(app);
      const states = await Promise.all(
        (await jobsFor(app, image.id)).map((j) => j.getState()),
      );
      expect(states.toSorted()).toEqual(['failed', 'waiting']); // the old failed job stays for inspection
    });
  });

  describe('reprocess', () => {
    it('queues a forced job for a ready image, once', async () => {
      const { image } = await service.enqueueImport(
        'https://example.com/r.jpg',
      );
      await getImportQueue(app).obliterate({ force: true });
      await getDb(app)
        .update(imageUploads)
        .set({ status: 'ready' })
        .where(eq(imageUploads.id, image.id));

      await expect(service.reprocess(image.id)).resolves.toMatchObject({
        queued: true,
      });
      await expect(service.reprocess(image.id)).resolves.toMatchObject({
        queued: false,
      });
      const [job, ...more] = await jobsFor(app, image.id);
      expect(more).toEqual([]);
      expect(job.data).toEqual({ imageId: image.id, force: true });
    });
  });

  describe('reprocessWiderThan', () => {
    it('queues the ready originals wider than the width, once', async () => {
      const urls = ['wide', 'narrow', 'pending', 'alias'].map(
        (n) => `https://example.com/${n}.jpg`,
      );
      // Rows straight from the repository: no outbox message, so no import job races the test.
      const repo = app.get(ImagesRepository);
      const ids: string[] = [];
      for (const url of urls) ids.push((await repo.insertIfAbsent(url))!.id);
      const [wide, narrow, pending, alias] = ids;
      const set = (id: string, values: Partial<typeof imageUploads.$inferInsert>) =>
        getDb(app).update(imageUploads).set(values).where(eq(imageUploads.id, id));
      await set(wide, { status: 'ready', width: 3000 });
      await set(narrow, { status: 'ready', width: 800 });
      await set(pending, { width: 3000 });
      await set(alias, { status: 'ready', width: 3000, duplicateOf: wide });

      await expect(service.reprocessWiderThan(800)).resolves.toEqual({
        found: 1,
        queued: 1,
      });
      await expect(service.reprocessWiderThan(800)).resolves.toEqual({
        found: 1,
        queued: 0,
      });
      const [job, ...more] = await jobsFor(app, wide);
      expect(more).toEqual([]);
      expect(job.data).toEqual({ imageId: wide, force: true });
      expect(await jobsFor(app, narrow)).toEqual([]);

      await getImportQueue(app).obliterate({ force: true });
      await expect(service.reprocessWiderThan(0)).resolves.toEqual({
        found: 2,
        queued: 2,
      });
    });
  });

  describe('requeueStale', () => {
    async function insertRow(
      status: 'pending' | 'processing' | 'ready' | 'failed',
      ageMs: number,
    ) {
      const [row] = await getDb(app)
        .insert(imageUploads)
        .values({
          originalUrl: `https://example.com/${status}-${ageMs}.jpg`,
          status,
        })
        .returning();
      // Bypass $onUpdate: set updated_at explicitly via SQL.
      await getDb(app).execute(
        sql`UPDATE image_uploads SET updated_at = ${new Date(NOW.getTime() - ageMs)} WHERE id = ${row.id}`,
      );
      return row;
    }

    it('re-queues only stale pending/processing rows', async () => {
      const stalePending = await insertRow('pending', STALE_PENDING_MS + 1000);
      const freshPending = await insertRow('pending', STALE_PENDING_MS - 1000);
      const staleProcessing = await insertRow(
        'processing',
        STALE_PROCESSING_MS + 1000,
      );
      const freshProcessing = await insertRow(
        'processing',
        STALE_PENDING_MS + 1000,
      );
      await insertRow('ready', STALE_PROCESSING_MS * 10);
      await insertRow('failed', STALE_PROCESSING_MS * 10);

      await expect(service.requeueStale()).resolves.toBe(2);

      expect(await jobsFor(app, stalePending.id)).toHaveLength(1);
      expect(await jobsFor(app, staleProcessing.id)).toHaveLength(1);
      expect(await jobsFor(app, freshPending.id)).toHaveLength(0);
      expect(await jobsFor(app, freshProcessing.id)).toHaveLength(0);
    });

    it('does not duplicate a job that is still waiting', async () => {
      const row = await insertRow('pending', STALE_PENDING_MS + 1000);
      await expect(service.requeueStale()).resolves.toBe(1);
      await expect(service.requeueStale()).resolves.toBe(0);
      expect(await getImportQueue(app).getJobCounts('waiting')).toEqual({
        waiting: 1,
      });
      expect(row.status).toBe('pending');
    });
  });
});
