import { createHash } from 'node:crypto';
import { InMemoryDisk } from '@nestjs/storage';
import { DelayedError, UnrecoverableError, type Job } from 'bullmq';
import { configService } from '../../test/helpers/env.js';
import { silentMp3, silentMp3DurationMs } from '../../test/helpers/mp3.js';
import { audioRow } from '../../test/helpers/rows.js';
import type { HostRateLimiter } from '../uploads/host-rate-limiter.js';
import { StoredFileNotFoundError } from '../uploads/import-worker.js';
import { PUBLIC_CACHE_CONTROL } from '../uploads/uploads.constants.js';
import {
  DownloadError,
  type DownloadResult,
} from '../uploads/safe-download.js';
import { StorageSource } from '../uploads/storage-source.js';
import type { AudioDownloader } from './audio-downloader.js';
import {
  AudioImportProcessor,
  isPermanentAudioError,
} from './audio-import.processor.js';
import { InvalidAudioError } from './audio-probe.js';
import type { AudioImportJobData } from './audio.constants.js';
import type { AudioRepository } from './audio.repository.js';

const ID = '0193f000-0000-7000-8000-0000000000a1';
const STORED_URL = 'https://s3.iskusstvo.test/media/raw/uploads/song.mp3';

type FakeJob = Job<AudioImportJobData> & {
  moveToDelayed: ReturnType<typeof vi.fn>;
};

function job(attemptsMade = 0, data: Partial<AudioImportJobData> = {}) {
  const j = {
    data: { audioId: ID, ...data },
    attemptsMade,
    opts: { attempts: 3 },
    moveToDelayed: vi.fn(),
    updateData: vi.fn(async (next: AudioImportJobData) => {
      j.data = next;
    }),
  };
  return j as unknown as FakeJob;
}

const download = (body: Buffer): DownloadResult => ({
  body,
  contentType: 'audio/mpeg',
  finalUrl: 'x',
  sha256: 'x',
});

function setup(row = audioRow({ id: ID })) {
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
  const processor = new AudioImportProcessor(
    repo as unknown as AudioRepository,
    downloader as unknown as AudioDownloader,
    publicDisk,
    rawDisk,
    configService({ AUDIO_IMPORT_MAX_BYTES: '100000' }),
    limiter as unknown as HostRateLimiter,
    new StorageSource(configService()),
  );
  return { repo, downloader, limiter, publicDisk, rawDisk, processor };
}

describe('AudioImportProcessor', () => {
  it('downloads, checks and stores the mp3 under a versioned public key, then marks it ready', async () => {
    const { repo, downloader, publicDisk, processor } = setup();
    const mp3 = silentMp3(40);
    downloader.download.mockResolvedValue(download(mp3));

    const result = await processor.process(job(), 'token');

    expect(result).toEqual({
      status: 'ready',
      durationMs: silentMp3DurationMs(40),
    });
    expect(repo.markProcessing).toHaveBeenCalledWith(ID);
    const [key] = publicDisk.keys();
    expect(key).toMatch(new RegExp(`^audio/${ID}/track\\.[0-9a-f]{8}\\.mp3$`));
    const stored = await publicDisk.get(key);
    expect(stored.contentType).toBe('audio/mpeg');
    expect(stored.cacheControl).toBe(PUBLIC_CACHE_CONTROL);
    expect(Buffer.concat(await stored.body.toArray()).equals(mp3)).toBe(true);
    expect(repo.markReady).toHaveBeenCalledWith(ID, {
      durationMs: silentMp3DurationMs(40),
      bitrate: 128_000,
      sampleRate: 44_100,
      channels: 1,
      contentSha256: createHash('sha256').update(mp3).digest('hex'),
      sizeBytes: mp3.length,
      audio: key,
    });
  });

  it('reads a file in our raw/ area from storage, without downloading or a host slot', async () => {
    const { downloader, limiter, rawDisk, publicDisk, repo, processor } = setup(
      audioRow({ id: ID, originalUrl: STORED_URL }),
    );
    await rawDisk.put('uploads/song.mp3', silentMp3(10));

    await processor.process(job(), 'token');

    expect(downloader.download).not.toHaveBeenCalled();
    expect(limiter.reserve).not.toHaveBeenCalled();
    expect(rawDisk.keys()).toEqual(['uploads/song.mp3']); // left where it is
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
    const ready = setup(audioRow({ id: ID, status: 'ready' }));
    expect(await ready.processor.process(job())).toEqual({
      status: 'skipped',
      reason: 'already-ready',
    });
    expect(ready.repo.markProcessing).not.toHaveBeenCalled();
  });

  it('fails at once, without retrying, when the file is not an mp3', async () => {
    const { repo, downloader, publicDisk, processor } = setup();
    downloader.download.mockResolvedValue(download(Buffer.from('not audio')));

    await expect(processor.process(job())).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(repo.markFailed).toHaveBeenCalledWith(
      ID,
      expect.stringMatching(/mp3/),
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
    const gone = setup(audioRow({ id: ID, originalUrl: STORED_URL }));
    await expect(gone.processor.process(job())).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(gone.repo.markFailed).toHaveBeenCalledWith(
      ID,
      expect.stringMatching(/not found/),
    );

    const big = setup(audioRow({ id: ID, originalUrl: STORED_URL }));
    await big.rawDisk.put('uploads/song.mp3', silentMp3(300)); // > 100 000 bytes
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

    downloader.download.mockResolvedValue(download(silentMp3(5)));
    await processor.process(parked, 'token');
    expect(parked.data.hostSlotAt).toBeUndefined();
    expect(limiter.reserve).toHaveBeenCalledTimes(1);
  });

  it('classifies permanent errors', () => {
    expect(isPermanentAudioError(new InvalidAudioError('x'))).toBe(true);
    expect(isPermanentAudioError(new StoredFileNotFoundError('k'))).toBe(true);
    expect(isPermanentAudioError(new DownloadError('404', false))).toBe(true);
    expect(isPermanentAudioError(new DownloadError('503', true))).toBe(false);
    expect(isPermanentAudioError(new Error('boom'))).toBe(false);
  });

  it('sets the worker concurrency from config', () => {
    const { processor } = setup();
    const worker = { concurrency: 1 };
    Object.defineProperty(processor, 'worker', { value: worker });
    processor.onApplicationBootstrap();
    expect(worker.concurrency).toBe(2);
  });
});
