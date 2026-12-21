import { createHash, randomBytes } from 'node:crypto';
import { InMemoryDisk } from '@nestjs/storage';
import { DelayedError, UnrecoverableError, type Job } from 'bullmq';
import sharp from 'sharp';
import { configService } from '../../test/helpers/env.js';
import { makeImage } from '../../test/helpers/fixtures.js';
import { imageRow, readyRow } from '../../test/helpers/rows.js';
import type { HostRateLimiter } from '../uploads/host-rate-limiter.js';
import type { ImageDownloader } from './image-downloader.js';
import {
  ImageImportProcessor,
  isPermanent,
  MAX_RETRY_AFTER_DELAYS,
  TOO_MANY_REQUESTS_WAIT_MS,
} from './image-import.processor.js';
import { StoredFileNotFoundError } from '../uploads/import-worker.js';
import { InvalidImageError } from './image-pipeline.js';
import { type ImageImportJobData } from './images.constants.js';
import { PUBLIC_CACHE_CONTROL } from '../uploads/uploads.constants.js';
import {
  CONTENT_HASH_INDEX,
  type ImagesRepository,
} from './images.repository.js';
import {
  DownloadError,
  type DownloadResult,
} from '../uploads/safe-download.js';
import { StorageSource } from '../uploads/storage-source.js';

const ID = '0193f000-0000-7000-8000-0000000000aa';
const OTHER = '0193f000-0000-7000-8000-0000000000bb';
const SHA = 'f'.repeat(64);

interface JobOverrides {
  attemptsMade?: number;
  attemptsStarted?: number;
  attempts?: number | null;
  force?: boolean;
  data?: Partial<ImageImportJobData>;
}

type FakeJob = Job<ImageImportJobData> & {
  moveToDelayed: ReturnType<typeof vi.fn>;
  updateData: ReturnType<typeof vi.fn>;
};

function job(o: JobOverrides = {}): FakeJob {
  const made = o.attemptsMade ?? 0;
  const j = {
    data: { imageId: ID, ...(o.force ? { force: true } : {}), ...o.data },
    attemptsMade: made,
    attemptsStarted: o.attemptsStarted ?? made + 1,
    opts: o.attempts === null ? {} : { attempts: o.attempts ?? 3 },
    moveToDelayed: vi.fn(),
    updateData: vi.fn(async (data: ImageImportJobData) => {
      j.data = data; // like BullMQ: the job's data is replaced
    }),
  };
  return j as unknown as FakeJob;
}

const download = (
  body: Buffer,
  contentType = 'image/jpeg',
): DownloadResult => ({
  body,
  contentType,
  finalUrl: 'x',
  sha256: SHA,
});

function uniqueViolation() {
  return Object.assign(new Error('Failed query'), {
    cause: { code: '23505', constraint: CONTENT_HASH_INDEX },
  });
}

function setup(env: Record<string, string> = {}) {
  const repo = {
    findById: vi.fn().mockResolvedValue(imageRow({ id: ID })),
    findReadyByHash: vi.fn().mockResolvedValue(undefined),
    markProcessing: vi.fn(),
    markReady: vi.fn(),
    markFailed: vi.fn(),
    markAlias: vi.fn(),
    updateAliases: vi.fn().mockResolvedValue(0),
  };
  const downloader = { download: vi.fn() };
  const limiter = {
    reserve: vi.fn().mockResolvedValue(0),
    pause: vi.fn().mockResolvedValue(undefined),
    pausedFor: vi.fn().mockResolvedValue(0),
  };
  const publicDisk = new InMemoryDisk({
    publicUrl: 'https://s3.test/media/public/',
  });
  const rawDisk = new InMemoryDisk();
  const processor = new ImageImportProcessor(
    repo as unknown as ImagesRepository,
    downloader as unknown as ImageDownloader,
    publicDisk,
    rawDisk,
    configService({ IMAGE_WORKER_CONCURRENCY: '3', ...env }),
    limiter as unknown as HostRateLimiter,
    new StorageSource(configService()),
  );
  return { repo, downloader, limiter, publicDisk, rawDisk, processor };
}

const VERSIONED = (name: string, ext: string) =>
  new RegExp(`^images/${ID}/${name}\\.[0-9a-f]{8}\\.${ext}$`);

describe('ImageImportProcessor', () => {
  it('downloads, stores the raw original, uploads 4 versioned variants and marks the row ready', async () => {
    const { repo, downloader, publicDisk, rawDisk, processor } = setup();
    const original = await makeImage({
      width: 1600,
      height: 1000,
      format: 'png',
    });
    downloader.download.mockResolvedValue(download(original, 'image/png'));

    const result = await processor.process(job());

    expect(result).toEqual({ status: 'ready', width: 1600, height: 1000 });
    expect(repo.markProcessing).toHaveBeenCalledWith(ID);
    expect(repo.findReadyByHash).toHaveBeenCalledWith(SHA, ID);

    // Raw: untouched bytes, original extension, private disk, not versioned.
    expect(rawDisk.keys()).toEqual([`images/${ID}/original.png`]);
    const raw = await rawDisk.get(`images/${ID}/original.png`);
    expect(raw.contentType).toBe('image/png');
    expect(Buffer.concat(await raw.body.toArray()).equals(original)).toBe(true);

    const data = repo.markReady.mock.calls[0][1];
    expect(data).toMatchObject({
      width: 1600,
      height: 1000,
      ratio: 1.6,
      contentSha256: SHA,
      rawImage: `images/${ID}/original.png`,
      image: expect.stringMatching(VERSIONED('image', 'avif')),
      desktopThumb: expect.stringMatching(VERSIONED('desktop', 'avif')),
      mobileThumb: expect.stringMatching(VERSIONED('mobile', 'avif')),
      imageSocial: expect.stringMatching(VERSIONED('social', 'jpg')),
      dominantColor: expect.stringMatching(/^#[0-9a-f]{6}$/),
      placeholder: expect.any(String),
    });

    // Exactly the keys stored in the row, with long-lived immutable caching.
    expect(new Set(publicDisk.keys())).toEqual(
      new Set([
        data.image,
        data.desktopThumb,
        data.mobileThumb,
        data.imageSocial,
      ]),
    );
    expect(await publicDisk.stat(data.imageSocial)).toMatchObject({
      contentType: 'image/jpeg',
      cacheControl: PUBLIC_CACHE_CONTROL,
    });
    expect(await publicDisk.stat(data.image)).toMatchObject({
      contentType: 'image/avif',
      cacheControl: PUBLIC_CACHE_CONTROL,
    });
    const social = await publicDisk.get(data.imageSocial);
    const meta = await sharp(
      Buffer.concat(await social.body.toArray()),
    ).metadata();
    expect(meta).toMatchObject({ width: 1200, height: 630, format: 'jpeg' });
    expect(repo.markFailed).not.toHaveBeenCalled();
  });

  it('is idempotent: a retry with the same bytes writes the same keys', async () => {
    const { downloader, publicDisk, rawDisk, processor } = setup();
    downloader.download.mockResolvedValue(
      download(await makeImage({ width: 500, height: 400 })),
    );
    await processor.process(job());
    const keysAfterFirst = [...rawDisk.keys(), ...publicDisk.keys()];
    await processor.process(job({ attemptsMade: 1 }));
    expect([...rawDisk.keys(), ...publicDisk.keys()]).toEqual(keysAfterFirst);
  });

  it('skips a job whose row no longer exists', async () => {
    const { repo, downloader, processor } = setup();
    repo.findById.mockResolvedValue(undefined);
    await expect(processor.process(job())).resolves.toEqual({
      status: 'skipped',
      reason: 'missing',
    });
    expect(downloader.download).not.toHaveBeenCalled();
  });

  it('skips an image that is already ready (duplicate job)', async () => {
    const { repo, downloader, processor } = setup();
    repo.findById.mockResolvedValue(readyRow({ id: ID }));
    await expect(processor.process(job())).resolves.toEqual({
      status: 'skipped',
      reason: 'already-ready',
    });
    expect(downloader.download).not.toHaveBeenCalled();
    expect(repo.markProcessing).not.toHaveBeenCalled();
  });

  it('skips an alias even when forced (its original owns the files)', async () => {
    const { repo, downloader, processor } = setup();
    repo.findById.mockResolvedValue(readyRow({ id: ID, duplicateOf: OTHER }));
    await expect(processor.process(job({ force: true }))).resolves.toEqual({
      status: 'skipped',
      reason: 'alias',
    });
    expect(downloader.download).not.toHaveBeenCalled();
  });

  describe('content-hash dedup', () => {
    it('turns the row into an alias when another image has the same bytes', async () => {
      const { repo, downloader, publicDisk, rawDisk, processor } = setup();
      const original = readyRow({ id: OTHER });
      repo.findReadyByHash.mockResolvedValue(original);
      downloader.download.mockResolvedValue(
        download(Buffer.from('same bytes')),
      );

      await expect(processor.process(job())).resolves.toEqual({
        status: 'duplicate',
        of: OTHER,
      });
      expect(repo.markAlias).toHaveBeenCalledWith(ID, original);
      expect(repo.markReady).not.toHaveBeenCalled();
      expect([...rawDisk.keys(), ...publicDisk.keys()]).toEqual([]); // nothing encoded or stored
    });

    it('handles the race where another URL with the same bytes finished first', async () => {
      const { repo, downloader, publicDisk, rawDisk, processor } = setup();
      const winner = readyRow({ id: OTHER });
      repo.findReadyByHash
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(winner);
      repo.markReady.mockRejectedValue(uniqueViolation());
      downloader.download.mockResolvedValue(
        download(await makeImage({ width: 400, height: 300 })),
      );

      await expect(processor.process(job())).resolves.toEqual({
        status: 'duplicate',
        of: OTHER,
      });
      expect(repo.markAlias).toHaveBeenCalledWith(ID, winner);
      // The files this job uploaded are cleaned up again.
      expect([...rawDisk.keys(), ...publicDisk.keys()]).toEqual([]);
    });

    it('rethrows other database errors from markReady', async () => {
      const { repo, downloader, processor } = setup();
      const dbError = new Error('connection reset');
      repo.markReady.mockRejectedValue(dbError);
      downloader.download.mockResolvedValue(
        download(await makeImage({ width: 400, height: 300 })),
      );
      await expect(processor.process(job())).rejects.toBe(dbError);
      expect(repo.markAlias).not.toHaveBeenCalled();
    });

    it('rethrows the unique violation if the winner cannot be found', async () => {
      const { repo, downloader, processor } = setup();
      repo.markReady.mockRejectedValue(uniqueViolation());
      downloader.download.mockResolvedValue(
        download(await makeImage({ width: 400, height: 300 })),
      );
      await expect(processor.process(job())).rejects.toThrow('Failed query');
    });
  });

  describe('a file already in our bucket (raw/)', () => {
    const KEY = 'uploads/wave.jpg';
    const url = `https://s3.iskusstvo.test/media/raw/${KEY}`;

    it('reads it from storage and keeps it as the original: no download, no copy', async () => {
      const { repo, downloader, limiter, rawDisk, publicDisk, processor } =
        setup();
      repo.findById.mockResolvedValue(imageRow({ id: ID, originalUrl: url }));
      const original = await makeImage({ width: 640, height: 480 });
      await rawDisk.put(KEY, original, { contentType: 'image/jpeg' });
      const put = vi.spyOn(rawDisk, 'put');

      await expect(processor.process(job(), 'token')).resolves.toMatchObject({
        status: 'ready',
        width: 640,
      });

      expect(downloader.download).not.toHaveBeenCalled();
      expect(limiter.reserve).not.toHaveBeenCalled();
      expect(put).not.toHaveBeenCalled();
      expect(rawDisk.keys()).toEqual([KEY]); // still there, nothing else written
      expect(publicDisk.keys()).toHaveLength(4);
      expect(repo.markReady.mock.calls[0][1]).toMatchObject({
        rawImage: KEY,
        contentSha256: createHash('sha256').update(original).digest('hex'),
      });
    });

    it('becomes an alias of an image with the same bytes and leaves the file alone', async () => {
      const { repo, rawDisk, processor } = setup();
      repo.findById.mockResolvedValue(imageRow({ id: ID, originalUrl: url }));
      repo.findReadyByHash.mockResolvedValue(readyRow({ id: OTHER }));
      await rawDisk.put(KEY, await makeImage({ width: 50, height: 50 }));
      await expect(processor.process(job())).resolves.toEqual({
        status: 'duplicate',
        of: OTHER,
      });
      expect(rawDisk.keys()).toEqual([KEY]);
    });

    it('never deletes the stored file when losing the same-bytes race', async () => {
      const { repo, rawDisk, publicDisk, processor } = setup();
      repo.findById.mockResolvedValue(imageRow({ id: ID, originalUrl: url }));
      repo.markReady.mockRejectedValue(uniqueViolation());
      repo.findReadyByHash
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(readyRow({ id: OTHER }));
      await rawDisk.put(KEY, await makeImage({ width: 60, height: 40 }));

      await expect(processor.process(job())).resolves.toEqual({
        status: 'duplicate',
        of: OTHER,
      });
      expect(rawDisk.keys()).toEqual([KEY]); // the user's file
      expect(publicDisk.keys()).toEqual([]); // our variants were removed
    });

    it('fails permanently when the file is not in storage', async () => {
      const { repo, processor } = setup();
      repo.findById.mockResolvedValue(imageRow({ id: ID, originalUrl: url }));
      await expect(processor.process(job())).rejects.toBeInstanceOf(
        UnrecoverableError,
      );
      expect(repo.markFailed).toHaveBeenCalledWith(
        ID,
        `File not found in storage: raw/${KEY}`,
      );
      expect(isPermanent(new StoredFileNotFoundError(KEY))).toBe(true);
    });

    it('refuses a stored file over the size limit', async () => {
      const { repo, rawDisk, processor } = setup({
        IMAGE_IMPORT_MAX_BYTES: String(50 * 1024 * 1024),
      });
      repo.findById.mockResolvedValue(imageRow({ id: ID, originalUrl: url }));
      await rawDisk.put(KEY, Buffer.alloc(51 * 1024 * 1024));
      await expect(processor.process(job())).rejects.toBeInstanceOf(
        UnrecoverableError,
      );
      expect(repo.markFailed).toHaveBeenCalledWith(
        ID,
        'Image is larger than 50 MB',
      );
    });

    it('rethrows other storage errors as retryable', async () => {
      const { repo, rawDisk, processor } = setup();
      repo.findById.mockResolvedValue(imageRow({ id: ID, originalUrl: url }));
      vi.spyOn(rawDisk, 'get').mockRejectedValue(new Error('S3 busy'));
      await expect(processor.process(job())).rejects.toThrow('S3 busy');
      expect(repo.markFailed).not.toHaveBeenCalled(); // not the last attempt
    });
  });

  describe('originals over IMAGE_ORIGINAL_MAX_BYTES', () => {
    const LIMIT = 64 * 1024;
    const big = () => {
      const width = 700;
      const height = 500;
      const data = randomBytes(width * height * 3);
      return sharp(data, { raw: { width, height, channels: 3 } })
        .png()
        .toBuffer();
    };

    it('stores a downloaded one as a compressed JPEG; variants and hash come from the source', async () => {
      const { repo, downloader, rawDisk, processor } = setup({
        IMAGE_ORIGINAL_MAX_BYTES: String(LIMIT),
      });
      const source = await big();
      downloader.download.mockResolvedValue(download(source, 'image/png'));

      await expect(processor.process(job())).resolves.toMatchObject({
        status: 'ready',
        width: 700,
        height: 500,
      });

      expect(rawDisk.keys()).toEqual([`images/${ID}/original.jpg`]);
      const raw = await rawDisk.get(`images/${ID}/original.jpg`);
      expect(raw.contentType).toBe('image/jpeg');
      expect(raw.size).toBeLessThanOrEqual(LIMIT);
      expect(repo.markReady.mock.calls[0][1]).toMatchObject({
        rawImage: `images/${ID}/original.jpg`,
        contentSha256: SHA,
        width: 700,
      });
    });

    it('keeps a big file put into raw/ untouched and stores a compressed copy', async () => {
      const KEY = 'uploads/huge.png';
      const { repo, rawDisk, processor } = setup({
        IMAGE_ORIGINAL_MAX_BYTES: String(LIMIT),
      });
      repo.findById.mockResolvedValue(
        imageRow({
          id: ID,
          originalUrl: `https://s3.iskusstvo.test/media/raw/${KEY}`,
        }),
      );
      const source = await big();
      await rawDisk.put(KEY, source, { contentType: 'image/png' });

      await processor.process(job());

      expect(new Set(rawDisk.keys())).toEqual(
        new Set([KEY, `images/${ID}/original.jpg`]),
      );
      const kept = await rawDisk.get(KEY);
      expect(Buffer.concat(await kept.body.toArray()).equals(source)).toBe(
        true,
      );
      expect(repo.markReady.mock.calls[0][1].rawImage).toBe(
        `images/${ID}/original.jpg`,
      );
    });

    it('never deletes a file of raw/ when a reprocess replaces it with a compressed copy', async () => {
      const KEY = 'uploads/huge.png';
      const { repo, rawDisk, processor } = setup({
        IMAGE_ORIGINAL_MAX_BYTES: String(LIMIT),
      });
      repo.findById.mockResolvedValue(readyRow({ id: ID, rawImage: KEY }));
      await rawDisk.put(KEY, await big(), { contentType: 'image/png' });

      await processor.process(job({ force: true }));

      expect(new Set(rawDisk.keys())).toEqual(
        new Set([KEY, `images/${ID}/original.jpg`]),
      );
    });
  });

  describe('forced reprocess', () => {
    it('works from the stored original: no download, no host slot', async () => {
      const { repo, downloader, limiter, rawDisk, processor } = setup();
      const original = await makeImage({ width: 900, height: 600 });
      repo.findById.mockResolvedValue(
        readyRow({ id: ID, rawImage: `images/${ID}/original.jpg` }),
      );
      await rawDisk.put(`images/${ID}/original.jpg`, original, {
        contentType: 'image/jpeg',
      });
      const put = vi.spyOn(rawDisk, 'put');

      await expect(
        processor.process(job({ force: true }), 'token'),
      ).resolves.toMatchObject({ status: 'ready', width: 900, height: 600 });

      expect(downloader.download).not.toHaveBeenCalled();
      expect(limiter.reserve).not.toHaveBeenCalled();
      expect(put).not.toHaveBeenCalled(); // the original is already stored under its key
      expect(repo.markReady.mock.calls[0][1]).toMatchObject({
        rawImage: `images/${ID}/original.jpg`,
        contentSha256: createHash('sha256').update(original).digest('hex'),
      });
    });

    it('fails (row untouched) when there is no stored original', async () => {
      const { repo, processor } = setup();
      repo.findById.mockResolvedValue(readyRow({ id: ID, rawImage: null }));
      await expect(processor.process(job({ force: true }))).rejects.toThrow(
        'no stored original',
      );
      expect(repo.markReady).not.toHaveBeenCalled();
      expect(repo.markFailed).not.toHaveBeenCalled();
    });

    it('stores new files, updates aliases, then deletes the old files', async () => {
      const { repo, downloader, publicDisk, rawDisk, processor } = setup();
      const old = readyRow({
        id: ID,
        rawImage: `images/${ID}/original.jpg`,
        image: `images/${ID}/image.00000000.avif`,
        imageSocial: `images/${ID}/social.00000000.jpg`,
        desktopThumb: `images/${ID}/desktop.00000000.avif`,
        mobileThumb: `images/${ID}/mobile.00000000.avif`,
      });
      repo.findById.mockResolvedValue(old);
      for (const key of [
        old.image!,
        old.imageSocial!,
        old.desktopThumb!,
        old.mobileThumb!,
      ]) {
        await publicDisk.put(key, Buffer.from('old'));
      }
      await rawDisk.put(
        old.rawImage!,
        await makeImage({ width: 900, height: 600 }),
      );

      await expect(
        processor.process(job({ force: true })),
      ).resolves.toMatchObject({ status: 'ready' });

      expect(repo.markProcessing).not.toHaveBeenCalled(); // stays ready, old files keep serving
      expect(repo.findReadyByHash).not.toHaveBeenCalled();
      const data = repo.markReady.mock.calls[0][1];
      expect(repo.updateAliases).toHaveBeenCalledWith(ID, data);
      expect(new Set(publicDisk.keys())).toEqual(
        new Set([
          data.image,
          data.desktopThumb,
          data.mobileThumb,
          data.imageSocial,
        ]),
      );
      // The stored original stays where it is.
      expect(rawDisk.keys()).toEqual([`images/${ID}/original.jpg`]);
      expect(downloader.download).not.toHaveBeenCalled();
    });

    it('logs but does not fail when old files cannot be deleted', async () => {
      const { repo, publicDisk, rawDisk, processor } = setup();
      repo.findById.mockResolvedValue(
        readyRow({ id: ID, rawImage: `images/${ID}/original.jpg` }),
      );
      await rawDisk.put(
        `images/${ID}/original.jpg`,
        await makeImage({ width: 300, height: 200 }),
      );
      vi.spyOn(publicDisk, 'delete').mockRejectedValue(new Error('S3 down'));
      await expect(
        processor.process(job({ force: true })),
      ).resolves.toMatchObject({ status: 'ready' });
    });

    it('keeps the row ready and untouched when the reprocess fails', async () => {
      const { repo, rawDisk, processor } = setup();
      repo.findById.mockResolvedValue(
        readyRow({ id: ID, rawImage: `images/${ID}/original.jpg` }),
      );
      await rawDisk.put(`images/${ID}/original.jpg`, Buffer.from('<html>'));
      await expect(processor.process(job({ force: true }))).rejects.toThrow(
        'Unreadable image',
      );
      expect(repo.markFailed).not.toHaveBeenCalled();
      expect(repo.markReady).not.toHaveBeenCalled();
    });
  });

  describe('failures and retries', () => {
    it('rethrows a retryable error and keeps the row processing on non-final attempts', async () => {
      const { repo, downloader, processor } = setup();
      const error = new DownloadError('Source responded with HTTP 503', true);
      downloader.download.mockRejectedValue(error);

      await expect(
        processor.process(job({ attemptsMade: 0, attempts: 3 })),
      ).rejects.toBe(error);
      expect(repo.markFailed).not.toHaveBeenCalled();
    });

    it('marks failed on the last attempt of a retryable error', async () => {
      const { repo, downloader, processor } = setup();
      const error = new DownloadError('Download timed out', true);
      downloader.download.mockRejectedValue(error);

      await expect(
        processor.process(job({ attemptsMade: 2, attempts: 3 })),
      ).rejects.toBe(error);
      expect(repo.markFailed).toHaveBeenCalledWith(ID, 'Download timed out');
    });

    it('does not count Retry-After delays or stalls as attempts', async () => {
      const { repo, downloader, processor } = setup();
      downloader.download.mockRejectedValue(
        new DownloadError('HTTP 503', true),
      );
      // Started 3 times, but only 1 attempt actually failed so far.
      await expect(
        processor.process(job({ attemptsMade: 1, attemptsStarted: 3 })),
      ).rejects.toThrow('HTTP 503');
      expect(repo.markFailed).not.toHaveBeenCalled();
    });

    it('treats a missing attempts option as a single attempt', async () => {
      const { repo, downloader, processor } = setup();
      downloader.download.mockRejectedValue(new Error('socket hang up'));
      await expect(processor.process(job({ attempts: null }))).rejects.toThrow(
        'socket hang up',
      );
      expect(repo.markFailed).toHaveBeenCalledWith(ID, 'socket hang up');
    });

    it.each([
      [
        'a permanent download error',
        new DownloadError('Source responded with HTTP 404', false),
      ],
      ['an invalid image', new InvalidImageError('Unreadable image: bad')],
    ])(
      'fails immediately on %s (UnrecoverableError, no more retries)',
      async (_name, error) => {
        const { repo, downloader, processor } = setup();
        downloader.download.mockRejectedValue(error);

        const thrown = await processor.process(job()).catch((e: unknown) => e);
        expect(thrown).toBeInstanceOf(UnrecoverableError);
        expect((thrown as Error).message).toBe(error.message);
        expect(repo.markFailed).toHaveBeenCalledWith(ID, error.message);
      },
    );

    it('fails permanently when the downloaded bytes are not an image', async () => {
      const { repo, downloader, processor } = setup();
      downloader.download.mockResolvedValue(download(Buffer.from('<html>')));
      await expect(processor.process(job())).rejects.toBeInstanceOf(
        UnrecoverableError,
      );
      expect(repo.markFailed).toHaveBeenCalledWith(
        ID,
        expect.stringMatching(/Unreadable image/),
      );
    });

    it('stringifies non-Error throwables', async () => {
      const { repo, downloader, processor } = setup();
      downloader.download.mockRejectedValue('weird');
      await expect(processor.process(job({ attemptsMade: 2 }))).rejects.toBe(
        'weird',
      );
      expect(repo.markFailed).toHaveBeenCalledWith(ID, 'weird');
    });
  });

  describe('Retry-After', () => {
    const busy = () =>
      new DownloadError('Source responded with HTTP 429', true, 30_000);

    it('parks the job for exactly the requested time without using an attempt', async () => {
      const { repo, downloader, processor } = setup();
      downloader.download.mockRejectedValue(busy());
      const j = job();
      const before = Date.now();

      await expect(processor.process(j, 'token-1')).rejects.toBeInstanceOf(
        DelayedError,
      );
      const [until, token] = j.moveToDelayed.mock.calls[0];
      expect(token).toBe('token-1');
      expect(until).toBeGreaterThanOrEqual(before + 30_000);
      expect(until).toBeLessThan(Date.now() + 30_000 + 1000);
      expect(repo.markFailed).not.toHaveBeenCalled();
    });

    it('counts the delays in the job data', async () => {
      const { downloader, processor } = setup();
      downloader.download.mockRejectedValue(busy());
      const j = job({ data: { retryAfterDelays: 2 } });
      await expect(processor.process(j, 'token-1')).rejects.toBeInstanceOf(
        DelayedError,
      );
      expect(j.data.retryAfterDelays).toBe(3);
    });

    it('falls back to normal backoff after too many delays', async () => {
      const { downloader, processor } = setup();
      const error = busy();
      downloader.download.mockRejectedValue(error);
      const j = job({ data: { retryAfterDelays: MAX_RETRY_AFTER_DELAYS } });
      await expect(processor.process(j, 'token-1')).rejects.toBe(error);
      expect(j.moveToDelayed).not.toHaveBeenCalled();
    });

    it('still fails the row on the last attempt, ignoring Retry-After', async () => {
      const { repo, downloader, processor } = setup();
      downloader.download.mockRejectedValue(busy());
      const j = job({ attemptsMade: 2 });
      await expect(processor.process(j, 'token-1')).rejects.toThrow('HTTP 429');
      expect(j.moveToDelayed).not.toHaveBeenCalled();
      expect(repo.markFailed).toHaveBeenCalled();
    });

    it('waits a doubling minute after a 429 that names no time, and pauses the whole host', async () => {
      const { repo, downloader, limiter, processor } = setup();
      downloader.download.mockRejectedValue(
        new DownloadError(
          'Source responded with HTTP 429',
          true,
          undefined,
          429,
        ),
      );
      const j = job({ data: { retryAfterDelays: 2 } });
      const before = Date.now();
      await expect(processor.process(j, 'token-1')).rejects.toBeInstanceOf(
        DelayedError,
      );
      const [until] = j.moveToDelayed.mock.calls[0];
      expect(until).toBeGreaterThanOrEqual(
        before + 4 * TOO_MANY_REQUESTS_WAIT_MS,
      );
      expect(limiter.pause).toHaveBeenCalledWith(
        'example.com',
        4 * TOO_MANY_REQUESTS_WAIT_MS,
      );
      expect(repo.markFailed).not.toHaveBeenCalled();
    });

    it('pauses the host and waits when its firewall blocks us (403)', async () => {
      const { downloader, limiter, processor } = setup();
      downloader.download.mockRejectedValue(
        new DownloadError('Source responded with HTTP 403', true, 900_000, 403),
      );
      await expect(processor.process(job(), 'token-1')).rejects.toBeInstanceOf(
        DelayedError,
      );
      expect(limiter.pause).toHaveBeenCalledWith('example.com', 900_000);
    });

    it('needs the job token to move the job (not available outside a worker)', async () => {
      const { downloader, processor } = setup();
      const error = busy();
      downloader.download.mockRejectedValue(error);
      await expect(processor.process(job())).rejects.toBe(error);
    });
  });

  describe('per-host download slots', () => {
    it('downloads at once when the host is free', async () => {
      const { downloader, limiter, processor } = setup();
      downloader.download.mockResolvedValue(
        download(await makeImage({ width: 300, height: 200 })),
      );
      await expect(processor.process(job(), 'token-1')).resolves.toMatchObject({
        status: 'ready',
      });
      expect(limiter.reserve).toHaveBeenCalledWith('example.com');
    });

    it('parks the job until its reserved slot when the host is busy', async () => {
      const { repo, downloader, limiter, processor } = setup();
      limiter.reserve.mockResolvedValue(1500);
      const j = job();
      const before = Date.now();

      await expect(processor.process(j, 'token-1')).rejects.toBeInstanceOf(
        DelayedError,
      );

      const [until] = j.moveToDelayed.mock.calls[0];
      expect(until).toBeGreaterThanOrEqual(before + 1500);
      expect(j.data.hostSlotAt).toBe(until);
      expect(downloader.download).not.toHaveBeenCalled();
      expect(repo.markProcessing).not.toHaveBeenCalled(); // still pending while it waits
    });

    it('uses the reserved slot when woken up, without reserving another', async () => {
      const { downloader, limiter, processor } = setup();
      downloader.download.mockResolvedValue(
        download(await makeImage({ width: 300, height: 200 })),
      );
      const j = job({ data: { hostSlotAt: Date.now() } });

      await expect(processor.process(j, 'token-1')).resolves.toMatchObject({
        status: 'ready',
      });
      expect(limiter.reserve).not.toHaveBeenCalled();
      expect(j.data).not.toHaveProperty('hostSlotAt'); // a later retry queues for a slot again
    });

    it('reserves a new slot when woken up while the host is paused (a 429 since)', async () => {
      const { downloader, limiter, processor } = setup();
      limiter.pausedFor.mockResolvedValue(30_000);
      limiter.reserve.mockResolvedValue(31_000);
      const j = job({ data: { hostSlotAt: Date.now() } });
      const before = Date.now();

      await expect(processor.process(j, 'token-1')).rejects.toBeInstanceOf(
        DelayedError,
      );
      expect(limiter.reserve).toHaveBeenCalledWith('example.com');
      expect(j.moveToDelayed.mock.calls[0][0]).toBeGreaterThanOrEqual(
        before + 31_000,
      );
      expect(downloader.download).not.toHaveBeenCalled();
    });

    it('does not rate-limit outside a worker (no job token)', async () => {
      const { downloader, limiter, processor } = setup();
      limiter.reserve.mockResolvedValue(5000);
      downloader.download.mockResolvedValue(
        download(await makeImage({ width: 300, height: 200 })),
      );
      await expect(processor.process(job())).resolves.toMatchObject({
        status: 'ready',
      });
      expect(limiter.reserve).not.toHaveBeenCalled();
    });
  });

  it('applies the configured worker concurrency on bootstrap', () => {
    const { processor } = setup();
    const worker = { concurrency: 1 };
    vi.spyOn(processor, 'worker', 'get').mockReturnValue(worker as never);
    processor.onApplicationBootstrap();
    expect(worker.concurrency).toBe(3);
  });
});

describe('isPermanent', () => {
  it.each([
    [new DownloadError('x', false), true],
    [new DownloadError('x', true), false],
    [new InvalidImageError('x'), true],
    [new Error('x'), false],
    ['string', false],
  ])('%s → %s', (error, expected) => {
    expect(isPermanent(error)).toBe(expected);
  });
});
