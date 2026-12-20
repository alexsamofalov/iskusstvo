import type { Queue } from 'bullmq';
import { configService } from '../../test/helpers/env.js';
import { imageRow, readyRow } from '../../test/helpers/rows.js';
import type { Outbox } from '@nestjs/outbox';
import {
  IMAGE_IMPORT_JOB,
  IMAGE_IMPORT_REQUESTED,
  importDedupId,
  STALE_PENDING_MS,
  STALE_PROCESSING_MS,
} from './images.constants.js';
import type { ImagesRepository } from './images.repository.js';
import { ImagesService } from './images.service.js';
import { StorageSource } from '../uploads/storage-source.js';
import { InvalidSourceUrlError } from '../uploads/url-normalize.js';

const TX = Symbol('tx');

interface AddOpts {
  jobId: string;
  deduplication: { id: string };
}

function setup() {
  const repo = {
    insertIfAbsent: vi.fn(),
    findByUrl: vi.fn(),
    findById: vi.fn(),
    listPage: vi.fn(),
    count: vi.fn(),
    resetFailed: vi.fn(),
    setRightsIfMissing: vi.fn(),
    findStale: vi.fn(),
    // Runs the callback with a fake transaction handle; a throw is a rollback.
    transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) =>
      work(TX),
    ),
  };
  const outbox = { add: vi.fn(), notify: vi.fn() };
  /** Dedup keys currently held (job waiting/delayed/active) → the job id holding them. */
  const held = new Map<string, string>();
  const queue = {
    // Mirrors BullMQ: a held dedup id returns the existing job instead of adding one.
    add: vi.fn(async (_name: string, _data: unknown, opts: AddOpts) => {
      const existing = held.get(opts.deduplication.id);
      if (existing) return { id: existing };
      held.set(opts.deduplication.id, opts.jobId);
      return { id: opts.jobId };
    }),
  };
  const now = new Date('2026-12-17T12:00:00Z');
  const service = new ImagesService(
    repo as unknown as ImagesRepository,
    queue as unknown as Queue,
    { now: () => now },
    outbox as unknown as Outbox,
    new StorageSource(configService()),
  );
  return { repo, queue, held, outbox, service, now };
}

describe('ImagesService.enqueueImport', () => {
  it('inserts the row and the import request in one transaction, then wakes the relay', async () => {
    const { repo, queue, outbox, service } = setup();
    const row = imageRow();
    repo.insertIfAbsent.mockResolvedValue(row);

    const result = await service.enqueueImport(
      'https://EXAMPLE.com/painting.jpg#top',
    );

    expect(repo.insertIfAbsent).toHaveBeenCalledWith(
      'https://example.com/painting.jpg',
      TX,
    );
    expect(outbox.add).toHaveBeenCalledWith(TX, {
      topic: IMAGE_IMPORT_REQUESTED,
      key: row.id,
      payload: { imageId: row.id },
      headers: {}, // trace context (traceparent) when OpenTelemetry is running
    });
    expect(outbox.notify).toHaveBeenCalledTimes(1);
    expect(queue.add).not.toHaveBeenCalled(); // the relay's handler does that, after commit
    expect(result).toEqual({ image: row, created: true, queued: true });
  });

  it('adds no message and does not notify when the transaction fails', async () => {
    const { repo, outbox, service } = setup();
    repo.insertIfAbsent.mockResolvedValue(imageRow());
    outbox.add.mockRejectedValue(new Error('connection lost'));
    await expect(
      service.enqueueImport('https://example.com/a.jpg'),
    ).rejects.toThrow('connection lost');
    expect(outbox.notify).not.toHaveBeenCalled();
  });

  it('returns the existing row without requesting an import for a known URL', async () => {
    const { repo, outbox, service } = setup();
    const existing = imageRow({ status: 'ready' });
    repo.insertIfAbsent.mockResolvedValue(undefined);
    repo.findByUrl.mockResolvedValue(existing);

    const result = await service.enqueueImport(
      'https://example.com/painting.jpg',
    );

    expect(result).toEqual({ image: existing, created: false, queued: false });
    expect(outbox.add).not.toHaveBeenCalled();
    expect(outbox.notify).not.toHaveBeenCalled();
    expect(repo.resetFailed).not.toHaveBeenCalled();
  });

  it('records the rights of an image that has none, and keeps those it has', async () => {
    const { repo, service } = setup();
    const rights = { license: 'pd' as const, credit: 'The Met' };
    repo.insertIfAbsent.mockResolvedValue(imageRow());
    const result = await service.enqueueImport(
      'https://example.com/painting.jpg',
      { rights },
    );
    expect(repo.setRightsIfMissing).toHaveBeenCalledWith(imageRow().id, rights);
    expect(result.image).toMatchObject({ license: 'pd', credit: 'The Met' });

    repo.setRightsIfMissing.mockClear();
    repo.insertIfAbsent.mockResolvedValue(undefined);
    repo.findByUrl.mockResolvedValue(imageRow({ license: 'cc0' }));
    await service.enqueueImport('https://example.com/painting.jpg', { rights });
    expect(repo.setRightsIfMissing).not.toHaveBeenCalled();
  });

  it('does not retry a failed image unless asked', async () => {
    const { repo, outbox, service } = setup();
    repo.insertIfAbsent.mockResolvedValue(undefined);
    repo.findByUrl.mockResolvedValue(
      imageRow({ status: 'failed', error: 'HTTP 404' }),
    );

    const result = await service.enqueueImport(
      'https://example.com/painting.jpg',
    );

    expect(result.queued).toBe(false);
    expect(outbox.add).not.toHaveBeenCalled();
  });

  it('retries a failed image with retryFailed: reset + request in one transaction', async () => {
    const { repo, outbox, service } = setup();
    const failed = imageRow({ status: 'failed', error: 'boom' });
    const reset = { ...failed, status: 'pending' as const, error: null };
    repo.insertIfAbsent.mockResolvedValue(undefined);
    repo.findByUrl.mockResolvedValue(failed);
    repo.resetFailed.mockResolvedValue(reset);

    const result = await service.enqueueImport(
      'https://example.com/painting.jpg',
      { retryFailed: true },
    );

    expect(repo.resetFailed).toHaveBeenCalledWith(failed.id, TX);
    expect(outbox.add).toHaveBeenCalledWith(
      TX,
      expect.objectContaining({ payload: { imageId: failed.id } }),
    );
    expect(outbox.notify).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ image: reset, created: false, queued: true });
  });

  it('reports not-queued when another caller reset the failed row first', async () => {
    const { repo, outbox, service } = setup();
    const failed = imageRow({ status: 'failed' });
    repo.insertIfAbsent.mockResolvedValue(undefined);
    repo.findByUrl.mockResolvedValue(failed);
    repo.resetFailed.mockResolvedValue(undefined);

    const result = await service.enqueueImport(failed.originalUrl, {
      retryFailed: true,
    });

    expect(result).toEqual({ image: failed, created: false, queued: false });
    expect(outbox.add).not.toHaveBeenCalled();
  });

  it('throws if the row vanished between insert and select', async () => {
    const { repo, service } = setup();
    repo.insertIfAbsent.mockResolvedValue(undefined);
    repo.findByUrl.mockResolvedValue(undefined);
    await expect(
      service.enqueueImport('https://example.com/a.jpg'),
    ).rejects.toThrow(/disappeared/);
  });

  it('rejects invalid URLs before touching the database', async () => {
    const { repo, service } = setup();
    await expect(
      service.enqueueImport('ftp://example.com/a.jpg'),
    ).rejects.toBeInstanceOf(InvalidSourceUrlError);
    expect(repo.insertIfAbsent).not.toHaveBeenCalled();
  });
});

describe('ImagesService.queueImport (BullMQ deduplication)', () => {
  it('adds one job deduplicated by the image id, with a fresh job id', async () => {
    const { queue, service } = setup();
    await expect(service.queueImport('img-1')).resolves.toBe(true);
    expect(queue.add).toHaveBeenCalledWith(
      IMAGE_IMPORT_JOB,
      { imageId: 'img-1' },
      {
        jobId: expect.stringMatching(/^img-1-[0-9a-f-]{36}$/),
        deduplication: { id: importDedupId('img-1') },
      },
    );
  });

  it('reports false when BullMQ deduplicates the add', async () => {
    const { held, service } = setup();
    held.set(importDedupId('img-1'), 'already-running');
    await expect(service.queueImport('img-1')).resolves.toBe(false);
  });

  it('gives every add a fresh job id (finished jobs never block a new one)', async () => {
    const { queue, held, service } = setup();
    await service.queueImport('img-1');
    held.clear(); // job finished → BullMQ releases the dedup key
    await service.queueImport('img-1');
    const [first, second] = queue.add.mock.calls.map((c) => c[2].jobId);
    expect(first).not.toBe(second);
  });
});

describe('ImagesService.reprocess', () => {
  it('queues a forced job for a ready image', async () => {
    const { repo, queue, service } = setup();
    const row = readyRow({ id: 'r' });
    repo.findById.mockResolvedValue(row);
    await expect(service.reprocess('r')).resolves.toEqual({
      image: row,
      queued: true,
    });
    expect(queue.add.mock.calls[0][1]).toEqual({ imageId: 'r', force: true });
  });

  it('reprocesses the original when given an alias', async () => {
    const { repo, queue, service } = setup();
    const original = readyRow({ id: 'orig' });
    repo.findById.mockImplementation(async (id: string) =>
      id === 'alias'
        ? readyRow({ id: 'alias', duplicateOf: 'orig' })
        : original,
    );
    await expect(service.reprocess('alias')).resolves.toEqual({
      image: original,
      queued: true,
    });
    expect(queue.add.mock.calls[0][1]).toEqual({
      imageId: 'orig',
      force: true,
    });
  });

  it.each([
    ['missing', undefined],
    ['not ready', imageRow({ status: 'processing' })],
  ])('returns undefined when the image is %s', async (_name, row) => {
    const { repo, queue, service } = setup();
    repo.findById.mockResolvedValue(row);
    await expect(service.reprocess('x')).resolves.toBeUndefined();
    expect(queue.add).not.toHaveBeenCalled();
  });
});

describe('ImagesService.requeueStale', () => {
  it('queries with the configured ages and re-queues rows without a live job', async () => {
    const { repo, queue, held, service, now } = setup();
    const rows = ['a', 'b', 'c'].map((id) => imageRow({ id }));
    repo.findStale.mockResolvedValue(rows);
    held.set(importDedupId('c'), 'running'); // job still waiting/running → left alone

    await expect(service.requeueStale()).resolves.toBe(2);

    expect(repo.findStale).toHaveBeenCalledWith(
      now,
      STALE_PENDING_MS,
      STALE_PROCESSING_MS,
    );
    expect(queue.add).toHaveBeenCalledTimes(3);
  });

  it('returns 0 when nothing is stale', async () => {
    const { repo, service } = setup();
    repo.findStale.mockResolvedValue([]);
    await expect(service.requeueStale()).resolves.toBe(0);
  });
});

describe('ImagesService read methods', () => {
  it('delegates findById, listPage and count to the repository', async () => {
    const { repo, service } = setup();
    const row = imageRow();
    const cursor = { dateAdd: row.dateAdd, id: row.id };
    repo.findById.mockResolvedValue(row);
    repo.listPage.mockResolvedValue({ items: [row], hasNextPage: false });
    repo.count.mockResolvedValue(7);

    await expect(service.findById(row.id)).resolves.toBe(row);
    await expect(service.listPage(10, cursor)).resolves.toEqual({
      items: [row],
      hasNextPage: false,
    });
    expect(repo.listPage).toHaveBeenCalledWith(10, cursor);
    await expect(service.count()).resolves.toBe(7);
  });
});

describe('ImagesService.enqueueImport with a file already in our bucket', () => {
  it('stores one canonical URL, whichever endpoint or query string was used', async () => {
    const { repo, service } = setup();
    repo.insertIfAbsent.mockResolvedValue(imageRow());
    await service.enqueueImport(
      'http://s3:9000/media/raw/uploads/The%20Wave.jpg?X-Amz-Signature=x',
    );
    expect(repo.insertIfAbsent).toHaveBeenCalledWith(
      'https://s3.iskusstvo.test/media/raw/uploads/The%20Wave.jpg',
      TX,
    );
  });

  it('refuses files of our bucket outside raw/', async () => {
    const { repo, service } = setup();
    await expect(
      service.enqueueImport(
        'https://s3.iskusstvo.test/media/public/images/x/image.avif',
      ),
    ).rejects.toBeInstanceOf(InvalidSourceUrlError);
    expect(repo.insertIfAbsent).not.toHaveBeenCalled();
  });
});
