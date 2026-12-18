import { InMemoryDisk } from '@nestjs/storage';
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
import {
  ImagesService,
  InvalidUploadError,
  UploadNotReceivedError,
} from './images.service.js';
import { InvalidImageUrlError } from './url-normalize.js';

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
    findStale: vi.fn(),
    insertUpload: vi.fn(),
    markUploaded: vi.fn(),
    findAbandonedUploads: vi.fn().mockResolvedValue([]),
    deleteAwaitingUpload: vi.fn().mockResolvedValue(true),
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
  const uploadSigner = {
    signedUpload: vi.fn(async (key: string, opts: object) => ({
      url: `https://s3.test/media/raw/${key}?X-Amz-Signature=x`,
      method: 'PUT' as const,
      headers: { 'content-type': 'image/png' },
      expiresAt: now,
      opts,
    })),
  };
  const rawDisk = new InMemoryDisk();
  const service = new ImagesService(
    repo as unknown as ImagesRepository,
    queue as unknown as Queue,
    { now: () => now },
    outbox as unknown as Outbox,
    uploadSigner as unknown as InMemoryDisk,
    rawDisk,
    configService({
      IMAGE_IMPORT_MAX_BYTES: String(1024 * 1024),
      IMAGE_UPLOAD_URL_TTL_SEC: '600',
    }),
  );
  return { repo, queue, held, outbox, uploadSigner, rawDisk, service, now };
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

    const result = await service.enqueueImport(failed.originalUrl!, {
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
    ).rejects.toBeInstanceOf(InvalidImageUrlError);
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

describe('ImagesService uploads', () => {
  const upload = (o: Partial<Parameters<typeof imageRow>[0]> = {}) =>
    imageRow({
      source: 'upload',
      originalUrl: null,
      status: 'awaiting_upload',
      ...o,
    });

  describe('createUpload', () => {
    it('creates an awaiting row and signs a PUT for exactly this type and size', async () => {
      const { repo, uploadSigner, service } = setup();
      const row = upload();
      repo.insertUpload.mockResolvedValue(row);

      const result = await service.createUpload({
        contentType: ' Image/PNG ',
        size: 1234,
      });

      expect(result.image).toBe(row);
      expect(uploadSigner.signedUpload).toHaveBeenCalledWith(
        `incoming/${row.id}`,
        { contentType: 'image/png', contentLength: 1234, expiresIn: '600s' },
      );
      expect(result.upload.url).toContain(`raw/incoming/${row.id}`);
    });

    it.each([
      ['image/svg+xml', 10, /Unsupported content type/],
      ['text/html', 10, /Unsupported content type/],
      ['image/png', 0, /Size must be between/],
      ['image/png', 1.5, /Size must be between/],
      ['image/png', 1024 * 1024 + 1, /Size must be between 1 byte and 1 MB/],
    ])(
      'refuses %s of %d bytes before creating anything',
      async (contentType, size, message) => {
        const { repo, service } = setup();
        await expect(
          service.createUpload({ contentType, size }),
        ).rejects.toThrow(message);
        await expect(
          service.createUpload({ contentType, size }),
        ).rejects.toBeInstanceOf(InvalidUploadError);
        expect(repo.insertUpload).not.toHaveBeenCalled();
      },
    );
  });

  describe('uploadFile (CLI)', () => {
    it('stores the file where a client upload lands, then completes it', async () => {
      const { repo, rawDisk, outbox, service } = setup();
      const row = upload();
      repo.insertUpload.mockResolvedValue(row);
      repo.findById.mockResolvedValue(row);
      repo.markUploaded.mockResolvedValue({ ...row, status: 'pending' });

      await expect(
        service.uploadFile(Buffer.from('jpeg'), 'image/jpeg'),
      ).resolves.toMatchObject({ queued: true, image: { status: 'pending' } });
      const stored = await rawDisk.get(`incoming/${row.id}`);
      expect(stored.contentType).toBe('image/jpeg');
      expect(outbox.add).toHaveBeenCalled();
    });

    it('validates like createUpload', async () => {
      const { repo, service } = setup();
      await expect(
        service.uploadFile(Buffer.from('<svg/>'), 'image/svg+xml'),
      ).rejects.toBeInstanceOf(InvalidUploadError);
      expect(repo.insertUpload).not.toHaveBeenCalled();
    });

    it('fails loudly if the row vanished before completion', async () => {
      const { repo, service } = setup();
      repo.insertUpload.mockResolvedValue(upload());
      repo.findById.mockResolvedValue(undefined);
      await expect(
        service.uploadFile(Buffer.from('jpeg'), 'image/jpeg'),
      ).rejects.toThrow(/disappeared/);
    });
  });

  describe('completeUpload', () => {
    it('queues the import (row + outbox message in one transaction) once the file is there', async () => {
      const { repo, outbox, rawDisk, service } = setup();
      const row = upload();
      const pending = { ...row, status: 'pending' as const };
      repo.findById.mockResolvedValue(row);
      repo.markUploaded.mockResolvedValue(pending);
      await rawDisk.put(`incoming/${row.id}`, Buffer.from('png'));

      await expect(service.completeUpload(row.id)).resolves.toEqual({
        image: pending,
        queued: true,
      });
      expect(repo.markUploaded).toHaveBeenCalledWith(row.id, TX);
      expect(outbox.add).toHaveBeenCalledWith(
        TX,
        expect.objectContaining({ payload: { imageId: row.id } }),
      );
      expect(outbox.notify).toHaveBeenCalled();
    });

    it('refuses to queue before the file has arrived', async () => {
      const { repo, outbox, service } = setup();
      const row = upload();
      repo.findById.mockResolvedValue(row);
      await expect(service.completeUpload(row.id)).rejects.toBeInstanceOf(
        UploadNotReceivedError,
      );
      expect(repo.markUploaded).not.toHaveBeenCalled();
      expect(outbox.add).not.toHaveBeenCalled();
    });

    it('retries a failed upload whose file is still stored', async () => {
      const { repo, rawDisk, service } = setup();
      const row = upload({ status: 'failed', error: 'timeout' });
      repo.findById.mockResolvedValue(row);
      repo.markUploaded.mockResolvedValue({ ...row, status: 'pending' });
      await rawDisk.put(`incoming/${row.id}`, Buffer.from('png'));
      await expect(service.completeUpload(row.id)).resolves.toMatchObject({
        queued: true,
      });
    });

    it('is idempotent: an upload already queued or done is returned unchanged', async () => {
      const { repo, outbox, service } = setup();
      for (const status of ['pending', 'processing', 'ready'] as const) {
        const row = upload({ status });
        repo.findById.mockResolvedValue(row);
        await expect(service.completeUpload(row.id)).resolves.toEqual({
          image: row,
          queued: false,
        });
      }
      expect(outbox.add).not.toHaveBeenCalled();
    });

    it('reports not-queued when a concurrent call completed it first', async () => {
      const { repo, outbox, rawDisk, service } = setup();
      const row = upload();
      const pending = { ...row, status: 'pending' as const };
      repo.findById.mockResolvedValueOnce(row).mockResolvedValueOnce(pending);
      repo.markUploaded.mockResolvedValue(undefined);
      await rawDisk.put(`incoming/${row.id}`, Buffer.from('png'));
      await expect(service.completeUpload(row.id)).resolves.toEqual({
        image: pending,
        queued: false,
      });
      expect(outbox.add).not.toHaveBeenCalled();
      expect(outbox.notify).not.toHaveBeenCalled();
    });

    it('returns undefined for unknown ids and URL imports', async () => {
      const { repo, service } = setup();
      repo.findById.mockResolvedValueOnce(undefined);
      await expect(service.completeUpload('x')).resolves.toBeUndefined();
      repo.findById.mockResolvedValueOnce(imageRow());
      await expect(service.completeUpload('x')).resolves.toBeUndefined();
    });
  });
});

describe('ImagesService.discardAbandonedUploads', () => {
  it('looks for uploads older than the URL lifetime plus a grace period', async () => {
    const { repo, service, now } = setup();
    await expect(service.discardAbandonedUploads()).resolves.toBe(0);
    // TTL 600 s (setup) + 1 h grace
    expect(repo.findAbandonedUploads).toHaveBeenCalledWith(
      new Date(now.getTime() - 600_000 - 3_600_000),
    );
  });

  it('deletes each row, then its partial file if any', async () => {
    const { repo, rawDisk, service } = setup();
    repo.findAbandonedUploads.mockResolvedValue(['a', 'b']);
    await rawDisk.put('incoming/a', Buffer.from('half a file'));

    await expect(service.discardAbandonedUploads()).resolves.toBe(2);
    expect(repo.deleteAwaitingUpload.mock.calls).toEqual([['a'], ['b']]);
    expect(rawDisk.keys()).toEqual([]);
  });

  it('leaves an upload alone when it was completed meanwhile', async () => {
    const { repo, rawDisk, service } = setup();
    repo.findAbandonedUploads.mockResolvedValue(['a']);
    repo.deleteAwaitingUpload.mockResolvedValue(false);
    await rawDisk.put('incoming/a', Buffer.from('file'));

    await expect(service.discardAbandonedUploads()).resolves.toBe(0);
    expect(rawDisk.keys()).toEqual(['incoming/a']);
  });

  it('counts the row as discarded even if the file cannot be deleted', async () => {
    const { repo, rawDisk, service } = setup();
    repo.findAbandonedUploads.mockResolvedValue(['a']);
    vi.spyOn(rawDisk, 'delete').mockRejectedValue(new Error('S3 down'));
    await expect(service.discardAbandonedUploads()).resolves.toBe(1);
  });
});
