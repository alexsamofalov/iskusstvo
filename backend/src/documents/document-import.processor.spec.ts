import { createHash } from 'node:crypto';
import { InMemoryDisk } from '@nestjs/storage';
import { DelayedError, UnrecoverableError, type Job } from 'bullmq';
import { configService } from '../../test/helpers/env.js';
import { makeEpub, makePdf } from '../../test/helpers/documents.js';
import { documentRow } from '../../test/helpers/rows.js';
import type { HostRateLimiter } from '../uploads/host-rate-limiter.js';
import { StoredFileNotFoundError } from '../uploads/import-worker.js';
import { PUBLIC_CACHE_CONTROL } from '../uploads/uploads.constants.js';
import {
  DownloadError,
  type DownloadResult,
} from '../uploads/safe-download.js';
import { StorageSource } from '../uploads/storage-source.js';
import type { DocumentDownloader } from './document-downloader.js';
import {
  DocumentImportProcessor,
  isPermanentDocumentError,
} from './document-import.processor.js';
import { InvalidDocumentError } from './document-probe.js';
import type { DocumentImportJobData } from './document.constants.js';
import type { DocumentRepository } from './document.repository.js';

const ID = '0193f000-0000-7000-8000-0000000000a1';
const STORED_URL = 'https://s3.iskusstvo.test/media/raw/uploads/book.pdf';

type FakeJob = Job<DocumentImportJobData> & {
  moveToDelayed: ReturnType<typeof vi.fn>;
};

function job(attemptsMade = 0, data: Partial<DocumentImportJobData> = {}) {
  const j = {
    data: { documentId: ID, ...data },
    attemptsMade,
    opts: { attempts: 3 },
    moveToDelayed: vi.fn(),
    updateData: vi.fn(async (next: DocumentImportJobData) => {
      j.data = next;
    }),
  };
  return j as unknown as FakeJob;
}

const download = (body: Buffer): DownloadResult => ({
  body,
  contentType: 'application/pdf',
  finalUrl: 'x',
  sha256: 'x',
});

function setup(row = documentRow({ id: ID })) {
  const repo = {
    findById: vi.fn().mockResolvedValue(row),
    markProcessing: vi.fn(),
    markReady: vi.fn(),
    markFailed: vi.fn(),
  };
  const downloader = { download: vi.fn() };
  const limiter = { reserve: vi.fn().mockResolvedValue(0) };
  const publicDisk = new InMemoryDisk({
    publicUrl: 'https://s3.test/media/public/',
  });
  const rawDisk = new InMemoryDisk();
  const processor = new DocumentImportProcessor(
    repo as unknown as DocumentRepository,
    downloader as unknown as DocumentDownloader,
    publicDisk,
    rawDisk,
    configService({ DOCUMENT_IMPORT_MAX_BYTES: '100000' }),
    limiter as unknown as HostRateLimiter,
    new StorageSource(configService()),
  );
  return { repo, downloader, limiter, publicDisk, rawDisk, processor };
}

describe('DocumentImportProcessor', () => {
  it('downloads, checks and stores a pdf under a versioned public key, then marks it ready', async () => {
    const { repo, downloader, publicDisk, processor } = setup();
    const pdf = makePdf(7);
    downloader.download.mockResolvedValue(download(pdf));

    const result = await processor.process(job(), 'token');

    expect(result).toEqual({ status: 'ready', format: 'pdf', pageCount: 7 });
    expect(repo.markProcessing).toHaveBeenCalledWith(ID);
    const [key] = publicDisk.keys();
    expect(key).toMatch(new RegExp(`^books/${ID}/book\\.[0-9a-f]{8}\\.pdf$`));
    const stored = await publicDisk.get(key);
    expect(stored.contentType).toBe('application/pdf');
    expect(stored.cacheControl).toBe(PUBLIC_CACHE_CONTROL);
    expect(Buffer.concat(await stored.body.toArray()).equals(pdf)).toBe(true);
    expect(repo.markReady).toHaveBeenCalledWith(ID, {
      format: 'pdf',
      pageCount: 7,
      contentSha256: createHash('sha256').update(pdf).digest('hex'),
      sizeBytes: pdf.length,
      file: key,
    });
  });

  it('stores an epub with its own extension and content type, without a page count', async () => {
    const { repo, downloader, publicDisk, processor } = setup();
    downloader.download.mockResolvedValue(download(makeEpub()));

    expect(await processor.process(job(), 'token')).toEqual({
      status: 'ready',
      format: 'epub',
      pageCount: null,
    });
    const [key] = publicDisk.keys();
    expect(key).toMatch(/\.epub$/);
    expect((await publicDisk.get(key)).contentType).toBe(
      'application/epub+zip',
    );
    expect(repo.markReady).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({ format: 'epub', pageCount: null }),
    );
  });

  it('reads a file in our raw/ area from storage, without downloading or a host slot', async () => {
    const { downloader, limiter, rawDisk, publicDisk, repo, processor } = setup(
      documentRow({ id: ID, originalUrl: STORED_URL }),
    );
    await rawDisk.put('uploads/book.pdf', makePdf(2));

    await processor.process(job(), 'token');

    expect(downloader.download).not.toHaveBeenCalled();
    expect(limiter.reserve).not.toHaveBeenCalled();
    expect(rawDisk.keys()).toEqual(['uploads/book.pdf']); // left where it is
    expect(publicDisk.keys()).toHaveLength(1);
    expect(repo.markReady).toHaveBeenCalled();
  });

  it('skips a missing or ready row', async () => {
    const missing = setup();
    missing.repo.findById.mockResolvedValue(undefined);
    expect(await missing.processor.process(job())).toEqual({
      status: 'skipped',
      reason: 'missing',
    });
    const ready = setup(documentRow({ id: ID, status: 'ready' }));
    expect(await ready.processor.process(job())).toEqual({
      status: 'skipped',
      reason: 'already-ready',
    });
    expect(ready.repo.markProcessing).not.toHaveBeenCalled();
  });

  it('fails at once, without retrying, when the file is not a pdf or an epub', async () => {
    const { repo, downloader, publicDisk, processor } = setup();
    downloader.download.mockResolvedValue(download(Buffer.from('not a book')));

    await expect(processor.process(job())).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(repo.markFailed).toHaveBeenCalledWith(
      ID,
      expect.stringMatching(/pdf or epub/),
    );
    expect(publicDisk.keys()).toEqual([]);
  });

  it('lets the queue retry a temporary failure, and fails on the last attempt', async () => {
    const { repo, downloader, processor } = setup();
    const error = new DownloadError('Source responded with HTTP 503', true);
    downloader.download.mockRejectedValue(error);

    await expect(processor.process(job(0))).rejects.toBe(error);
    expect(repo.markFailed).not.toHaveBeenCalled();

    await expect(processor.process(job(2))).rejects.toBe(error);
    expect(repo.markFailed).toHaveBeenCalledWith(ID, error.message);
  });

  it('fails a raw/ file that is gone or too large', async () => {
    const gone = setup(documentRow({ id: ID, originalUrl: STORED_URL }));
    await expect(gone.processor.process(job())).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(gone.repo.markFailed).toHaveBeenCalledWith(
      ID,
      expect.stringMatching(/not found/),
    );

    const big = setup(documentRow({ id: ID, originalUrl: STORED_URL }));
    await big.rawDisk.put('uploads/book.pdf', Buffer.alloc(100_001)); // > 100 000 bytes
    await expect(big.processor.process(job())).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(big.repo.markFailed).toHaveBeenCalledWith(
      ID,
      expect.stringMatching(/larger than/),
    );
  });

  it('waits for the source host’s slot, then goes when woken up', async () => {
    const { limiter, downloader, processor } = setup();
    limiter.reserve.mockResolvedValue(500);
    const parked = job();

    await expect(processor.process(parked, 'token')).rejects.toBeInstanceOf(
      DelayedError,
    );
    expect(limiter.reserve).toHaveBeenCalledWith('example.com');
    expect(parked.moveToDelayed).toHaveBeenCalled();
    expect(parked.data.hostSlotAt).toEqual(expect.any(Number));
    expect(downloader.download).not.toHaveBeenCalled();

    downloader.download.mockResolvedValue(download(makePdf(1)));
    await processor.process(parked, 'token');
    expect(parked.data.hostSlotAt).toBeUndefined();
    expect(limiter.reserve).toHaveBeenCalledTimes(1);
  });

  it('classifies permanent errors', () => {
    expect(isPermanentDocumentError(new InvalidDocumentError('x'))).toBe(true);
    expect(isPermanentDocumentError(new StoredFileNotFoundError('k'))).toBe(
      true,
    );
    expect(isPermanentDocumentError(new DownloadError('404', false))).toBe(
      true,
    );
    expect(isPermanentDocumentError(new DownloadError('503', true))).toBe(
      false,
    );
    expect(isPermanentDocumentError(new Error('boom'))).toBe(false);
  });

  it('sets the worker concurrency from config', () => {
    const { processor } = setup();
    const worker = { concurrency: 1 };
    Object.defineProperty(processor, 'worker', { value: worker });
    processor.onApplicationBootstrap();
    expect(worker.concurrency).toBe(2);
  });
});
