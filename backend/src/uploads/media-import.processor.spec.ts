import { createHash } from 'node:crypto';
import { InMemoryDisk } from '@nestjs/storage';
import { DelayedError, UnrecoverableError, type Job } from 'bullmq';
import { makeEpub, makePdf } from '../../test/helpers/documents.js';
import { configService } from '../../test/helpers/env.js';
import { silentMp3, silentMp3DurationMs } from '../../test/helpers/mp3.js';
import { audioRow, documentRow } from '../../test/helpers/rows.js';
import { audioImport } from '../audio/audio.definition.js';
import { InvalidAudioError } from '../audio/audio-probe.js';
import { documentImport } from '../documents/document.definition.js';
import type { HostRateLimiter } from './host-rate-limiter.js';
import { StoredFileNotFoundError } from './import-worker.js';
import {
  type MediaImport,
  InvalidMediaError,
  isPermanentMediaError,
  type MediaJobData,
  type UploadRow,
} from './media-import.js';
import { DownloadError, type DownloadResult } from './safe-download.js';
import { StorageSource } from './storage-source.js';
import { PUBLIC_CACHE_CONTROL } from './uploads.constants.js';

// The books' side of a ready book file is the database's: test/integration covers it.
const { syncReadingMinutes } = vi.hoisted(() => ({
  syncReadingMinutes: vi.fn(async () => 0),
}));
vi.mock('../documents/reading-time.js', () => ({ syncReadingMinutes }));

/** The pipelines differ only in their types (info, row); the tests treat them alike. */
type AnyPipeline = MediaImport<object, UploadRow>;

const ID = '0193f000-0000-7000-8000-0000000000a1';

/**
 * Every kind of file runs the same tests: a valid file and how it is stored, plus the rules
 * that come from the shared pipeline (skips, failures, retries, host slots).
 */
const KINDS = [
  {
    name: 'audio',
    pipeline: audioImport as unknown as AnyPipeline,
    idKey: 'audioId',
    row: (extra = {}) => audioRow({ id: ID, ...extra }),
    maxBytesSetting: 'AUDIO_IMPORT_MAX_BYTES',
    rawName: 'song.mp3',
    valid: () => silentMp3(40),
    validInfo: {
      durationMs: silentMp3DurationMs(40),
      bitrate: 128_000,
      sampleRate: 44_100,
      channels: 1,
    },
    key: new RegExp(`^audio/${ID}/track\\.[0-9a-f]{8}\\.mp3$`),
    contentType: 'audio/mpeg',
    invalidMessage: /mp3/,
  },
  {
    name: 'book file',
    pipeline: documentImport as unknown as AnyPipeline,
    idKey: 'documentId',
    row: (extra = {}) => documentRow({ id: ID, ...extra }),
    maxBytesSetting: 'DOCUMENT_IMPORT_MAX_BYTES',
    rawName: 'book.pdf',
    valid: () => makePdf(7),
    validInfo: { format: 'pdf', pageCount: 7, wordCount: 0 },
    key: new RegExp(`^books/${ID}/book\\.[0-9a-f]{8}\\.pdf$`),
    contentType: 'application/pdf',
    invalidMessage: /pdf or epub/,
  },
] as const;

const download = (body: Buffer): DownloadResult => ({
  body,
  contentType: 'application/octet-stream',
  finalUrl: 'x',
  sha256: 'x',
});

describe.each(KINDS)('media import processor: $name', (kind) => {
  const storedUrl = `https://s3.iskusstvo.test/media/raw/uploads/${kind.rawName}`;

  type FakeJob = Job<MediaJobData> & {
    moveToDelayed: ReturnType<typeof vi.fn>;
  };

  function job(attemptsMade = 0, data: Partial<MediaJobData> = {}) {
    const j = {
      data: { [kind.idKey]: ID, ...data },
      attemptsMade,
      opts: { attempts: 3 },
      moveToDelayed: vi.fn(),
      updateData: vi.fn(async (next: MediaJobData) => {
        j.data = next;
      }),
    };
    return j as unknown as FakeJob;
  }

  function setup(row: object = kind.row()) {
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
    type Args = ConstructorParameters<typeof kind.pipeline.ImportProcessor>;
    const processor = new kind.pipeline.ImportProcessor(
      repo as unknown as Args[0],
      downloader as unknown as Args[1],
      publicDisk,
      rawDisk,
      configService({ [kind.maxBytesSetting]: '100000' }),
      limiter as unknown as HostRateLimiter,
      new StorageSource(configService()),
    );
    return { repo, downloader, limiter, publicDisk, rawDisk, processor };
  }

  it('downloads, checks and stores the file under a versioned public key, then marks it ready', async () => {
    const { repo, downloader, publicDisk, processor } = setup();
    const body = kind.valid();
    downloader.download.mockResolvedValue(download(body));

    const result = await processor.process(job(), 'token');

    expect(result).toEqual({ status: 'ready', ...kind.validInfo });
    expect(repo.markProcessing).toHaveBeenCalledWith(ID);
    const [key] = publicDisk.keys();
    expect(key).toMatch(kind.key);
    const stored = await publicDisk.get(key);
    expect(stored.contentType).toBe(kind.contentType);
    expect(stored.cacheControl).toBe(PUBLIC_CACHE_CONTROL);
    expect(Buffer.concat(await stored.body.toArray()).equals(body)).toBe(true);
    expect(repo.markReady).toHaveBeenCalledWith(ID, {
      ...kind.validInfo,
      contentSha256: createHash('sha256').update(body).digest('hex'),
      sizeBytes: body.length,
      file: key,
    });
  });

  it('reads a file in our raw/ area from storage, without downloading or a host slot', async () => {
    const { downloader, limiter, rawDisk, publicDisk, repo, processor } = setup(
      kind.row({ originalUrl: storedUrl }),
    );
    await rawDisk.put(`uploads/${kind.rawName}`, kind.valid());

    await processor.process(job(), 'token');

    expect(downloader.download).not.toHaveBeenCalled();
    expect(limiter.reserve).not.toHaveBeenCalled();
    expect(rawDisk.keys()).toEqual([`uploads/${kind.rawName}`]); // left where it is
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
    const ready = setup(kind.row({ status: 'ready' }));
    expect(await ready.processor.process(job())).toEqual({
      status: 'skipped',
      reason: 'already-ready',
    });
    expect(ready.repo.markProcessing).not.toHaveBeenCalled();
  });

  it('fails at once, without retrying, when the bytes are not this kind of file', async () => {
    const { repo, downloader, publicDisk, processor } = setup();
    downloader.download.mockResolvedValue(download(Buffer.from('not a file')));

    await expect(processor.process(job())).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(repo.markFailed).toHaveBeenCalledWith(
      ID,
      expect.stringMatching(kind.invalidMessage),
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
    const gone = setup(kind.row({ originalUrl: storedUrl }));
    await expect(gone.processor.process(job())).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(gone.repo.markFailed).toHaveBeenCalledWith(
      ID,
      expect.stringMatching(/not found/),
    );

    const big = setup(kind.row({ originalUrl: storedUrl }));
    await big.rawDisk.put(`uploads/${kind.rawName}`, Buffer.alloc(100_001));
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

    downloader.download.mockResolvedValue(download(kind.valid()));
    await processor.process(parked, 'token');
    expect(parked.data.hostSlotAt).toBeUndefined();
    expect(limiter.reserve).toHaveBeenCalledTimes(1);
  });

  it('sets the worker concurrency from config', () => {
    const { processor } = setup();
    const worker = { concurrency: 1 };
    Object.defineProperty(processor, 'worker', { value: worker });
    processor.onApplicationBootstrap();
    expect(worker.concurrency).toBe(2);
  });
});

/** A book file processor whose download returns `body`. */
function setupDocument(body: Buffer) {
  const publicDisk = new InMemoryDisk({ publicUrl: 'https://s3.test/p/' });
  const repo = {
    findById: vi.fn().mockResolvedValue(documentRow({ id: ID })),
    markProcessing: vi.fn(),
    markReady: vi.fn(),
    markFailed: vi.fn(),
  };
  type Args = ConstructorParameters<typeof documentImport.ImportProcessor>;
  const processor = new documentImport.ImportProcessor(
    repo as unknown as Args[0],
    {
      download: vi.fn().mockResolvedValue(download(body)),
    } as unknown as Args[1],
    publicDisk,
    new InMemoryDisk(),
    configService(),
    { reserve: vi.fn().mockResolvedValue(0) } as unknown as HostRateLimiter,
    new StorageSource(configService()),
  );
  return { publicDisk, repo, processor };
}

describe('media import: kind-specific details', () => {
  it('stores an epub with its own extension and content type, without a page count', async () => {
    const { publicDisk, processor } = setupDocument(makeEpub());
    const job = {
      data: { documentId: ID },
      attemptsMade: 0,
      opts: { attempts: 3 },
      updateData: vi.fn(),
    } as unknown as Job<MediaJobData>;

    expect(await processor.process(job, 'token')).toEqual({
      status: 'ready',
      format: 'epub',
      pageCount: null,
      wordCount: null,
    });
    expect(syncReadingMinutes).toHaveBeenCalledWith(undefined, {
      documentId: ID,
    });
    const [key] = publicDisk.keys();
    expect(key).toMatch(/\.epub$/);
    expect((await publicDisk.get(key)).contentType).toBe(
      'application/epub+zip',
    );
  });

  it('keeps a book file ready when its books can’t be updated', async () => {
    syncReadingMinutes.mockRejectedValueOnce(new Error('db down'));
    const { processor, repo } = setupDocument(makeEpub());
    const job = {
      data: { documentId: ID },
      attemptsMade: 0,
      opts: { attempts: 3 },
      updateData: vi.fn(),
    } as unknown as Job<MediaJobData>;
    expect(await processor.process(job, 'token')).toMatchObject({
      status: 'ready',
    });
    expect(repo.markFailed).not.toHaveBeenCalled();
  });

  it('names the classes after the kind, for logs and errors', () => {
    expect(audioImport.Service.name).toBe('AudioService');
    expect(documentImport.ImportProcessor.name).toBe('DocumentImportProcessor');
    expect(audioImport.Module.name).toBe('AudioModule');
  });

  it('classifies permanent errors', () => {
    expect(isPermanentMediaError(new InvalidAudioError('x'))).toBe(true);
    expect(isPermanentMediaError(new InvalidMediaError('x'))).toBe(true);
    expect(isPermanentMediaError(new StoredFileNotFoundError('k'))).toBe(true);
    expect(isPermanentMediaError(new DownloadError('404', false))).toBe(true);
    expect(isPermanentMediaError(new DownloadError('503', true))).toBe(false);
    expect(isPermanentMediaError(new Error('boom'))).toBe(false);
  });
});
