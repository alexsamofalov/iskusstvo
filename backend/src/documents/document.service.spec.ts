import type { Outbox } from '@nestjs/outbox';
import type { Queue } from 'bullmq';
import { configService } from '../../test/helpers/env.js';
import { documentRow } from '../../test/helpers/rows.js';
import { StorageSource } from '../uploads/storage-source.js';
import { InvalidSourceUrlError } from '../uploads/url-normalize.js';
import { DocumentImportRequestedHandler } from './document-import-requested.handler.js';
import {
  DOCUMENT_IMPORT_JOB,
  DOCUMENT_IMPORT_REQUESTED,
  documentDedupId,
} from './document.constants.js';
import type { DocumentRepository } from './document.repository.js';
import { DocumentService } from './document.service.js';

const TX = Symbol('tx');

function setup() {
  const repo = {
    insertIfAbsent: vi.fn(),
    findByUrl: vi.fn(),
    findById: vi.fn(),
    resetFailed: vi.fn(),
    transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) =>
      work(TX),
    ),
  };
  const outbox = { add: vi.fn(), notify: vi.fn() };
  const held = new Map<string, string>();
  const queue = {
    add: vi.fn(
      async (
        _name: string,
        _data: unknown,
        opts: { jobId: string; deduplication: { id: string } },
      ) => {
        const existing = held.get(opts.deduplication.id);
        if (existing) return { id: existing };
        held.set(opts.deduplication.id, opts.jobId);
        return { id: opts.jobId };
      },
    ),
  };
  const service = new DocumentService(
    repo as unknown as DocumentRepository,
    queue as unknown as Queue,
    outbox as unknown as Outbox,
    new StorageSource(configService()),
  );
  return { repo, outbox, queue, service };
}

describe('DocumentService', () => {
  it('inserts the row and its import request in one transaction', async () => {
    const { repo, outbox, service } = setup();
    const row = documentRow();
    repo.insertIfAbsent.mockResolvedValue(row);

    const result = await service.enqueueImport(
      'https://EXAMPLE.com/novel.pdf#x',
    );

    expect(repo.insertIfAbsent).toHaveBeenCalledWith(
      'https://example.com/novel.pdf',
      TX,
    );
    expect(outbox.add).toHaveBeenCalledWith(TX, {
      topic: DOCUMENT_IMPORT_REQUESTED,
      key: row.id,
      payload: { documentId: row.id },
      headers: {},
    });
    expect(outbox.notify).toHaveBeenCalled();
    expect(result).toEqual({ document: row, created: true, queued: true });
  });

  it('stores a raw/ URL of our bucket in its canonical form', async () => {
    const { repo, service } = setup();
    repo.insertIfAbsent.mockResolvedValue(documentRow());
    await service.enqueueImport(
      'http://s3:9000/media/raw/uploads/novel.pdf?X-Amz-Signature=abc',
    );
    expect(repo.insertIfAbsent).toHaveBeenCalledWith(
      'https://s3.iskusstvo.test/media/raw/uploads/novel.pdf',
      TX,
    );
  });

  it('does nothing for a known URL, and retries a failed one only when asked', async () => {
    const { repo, outbox, service } = setup();
    const failed = documentRow({ status: 'failed', error: 'x' });
    repo.insertIfAbsent.mockResolvedValue(undefined);
    repo.findByUrl.mockResolvedValue(failed);

    expect(await service.enqueueImport(failed.originalUrl)).toEqual({
      document: failed,
      created: false,
      queued: false,
    });
    expect(outbox.add).not.toHaveBeenCalled();

    const reset = { ...failed, status: 'pending' as const, error: null };
    repo.resetFailed.mockResolvedValue(reset);
    expect(
      await service.enqueueImport(failed.originalUrl, { retryFailed: true }),
    ).toEqual({ document: reset, created: false, queued: true });
    expect(outbox.add).toHaveBeenCalledTimes(1);
  });

  it('refuses invalid URLs and a row that vanished', async () => {
    const { repo, service } = setup();
    await expect(service.enqueueImport('ftp://x/a.pdf')).rejects.toBeInstanceOf(
      InvalidSourceUrlError,
    );
    repo.insertIfAbsent.mockResolvedValue(undefined);
    repo.findByUrl.mockResolvedValue(undefined);
    await expect(
      service.enqueueImport('https://example.com/a.pdf'),
    ).rejects.toThrow(/disappeared/);
  });

  it('queues one job per file while one is unfinished (deduplicated)', async () => {
    const { queue, service } = setup();
    expect(await service.queueImport('a')).toBe(true);
    expect(await service.queueImport('a')).toBe(false);
    expect(queue.add).toHaveBeenCalledWith(
      DOCUMENT_IMPORT_JOB,
      { documentId: 'a' },
      expect.objectContaining({ deduplication: { id: documentDedupId('a') } }),
    );
  });

  it('delivers outbox messages to the queue', async () => {
    const { queue, service } = setup();
    await new DocumentImportRequestedHandler(service).enqueue({
      documentId: 'b',
    });
    expect(queue.add).toHaveBeenCalledTimes(1);
  });

  it('finds a row by id', async () => {
    const { repo, service } = setup();
    repo.findById.mockResolvedValue(documentRow());
    expect(await service.findById('x')).toEqual(documentRow());
  });
});
