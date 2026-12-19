import { Processor, WorkerHost } from '@nestjs/bullmq';
import { createHash } from 'node:crypto';
import { Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  InjectDisk,
  StorageFileNotFoundError,
  type StorageDisk,
} from '@nestjs/storage';
import { DelayedError, UnrecoverableError, type Job } from 'bullmq';
import type { Env } from '../config/env.js';
import { HostRateLimiter } from '../images/host-rate-limiter.js';
import { StoredFileNotFoundError } from '../images/image-import.processor.js';
import { PUBLIC_CACHE_CONTROL } from '../images/images.constants.js';
import { DownloadError } from '../images/safe-download.js';
import { StorageSource } from '../images/storage-source.js';
import { PUBLIC_DISK, RAW_DISK } from '../storage/storage.config.js';
import { InvalidAudioError, probeMp3 } from './audio-probe.js';
import { AudioDownloader } from './audio-downloader.js';
import {
  AUDIO_CONTENT_TYPE,
  AUDIO_IMPORT_QUEUE,
  audioKey,
  type AudioImportJobData,
} from './audio.constants.js';
import { AudioRepository } from './audio.repository.js';

export type AudioJobResult =
  | { status: 'ready'; durationMs: number }
  | { status: 'skipped'; reason: 'missing' | 'already-ready' };

/**
 * Fetches the mp3 (downloaded, or read from our bucket's raw/ area), checks that it really is
 * an mp3, stores it as it is on the public disk under a content-versioned key, and marks the
 * row ready with its duration and bitrate. A retry writes the same key (same bytes), so it is
 * always safe. A file from raw/ is left where it is.
 */
@Processor(AUDIO_IMPORT_QUEUE)
export class AudioImportProcessor
  extends WorkerHost
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(AudioImportProcessor.name);

  constructor(
    private readonly repo: AudioRepository,
    private readonly downloader: AudioDownloader,
    @InjectDisk(PUBLIC_DISK) private readonly publicDisk: StorageDisk,
    @InjectDisk(RAW_DISK) private readonly rawDisk: StorageDisk,
    private readonly config: ConfigService<Env, true>,
    private readonly hostLimiter: HostRateLimiter,
    private readonly storageSource: StorageSource,
  ) {
    super();
  }

  onApplicationBootstrap(): void {
    this.worker.concurrency = this.config.get('AUDIO_WORKER_CONCURRENCY', {
      infer: true,
    });
  }

  async process(
    job: Job<AudioImportJobData>,
    token?: string,
  ): Promise<AudioJobResult> {
    const { audioId } = job.data;
    const row = await this.repo.findById(audioId);
    if (!row) return { status: 'skipped', reason: 'missing' };
    if (row.status === 'ready')
      return { status: 'skipped', reason: 'already-ready' };

    const storedKey = this.storageSource.rawKeyOf(row.originalUrl);
    if (storedKey === undefined)
      await this.waitForHostSlot(job, token, row.originalUrl);
    await this.repo.markProcessing(audioId);
    try {
      const body =
        storedKey === undefined
          ? (await this.downloader.download(row.originalUrl)).body
          : await this.readRawFile(storedKey);
      const info = await probeMp3(body);
      const key = audioKey(audioId, body);
      await this.publicDisk.put(key, body, {
        contentType: AUDIO_CONTENT_TYPE,
        cacheControl: PUBLIC_CACHE_CONTROL,
      });
      await this.repo.markReady(audioId, {
        ...info,
        contentSha256: createHash('sha256').update(body).digest('hex'),
        sizeBytes: body.length,
        audio: key,
      });
      this.logger.log(
        `Audio ${audioId} ready (${(info.durationMs / 1000).toFixed(1)} s)`,
      );
      return { status: 'ready', durationMs: info.durationMs };
    } catch (error) {
      return await this.handleFailure(job, error);
    }
  }

  /** Spaces out downloads per source host, shared with image imports (see HostRateLimiter). */
  private async waitForHostSlot(
    job: Job<AudioImportJobData>,
    token: string | undefined,
    url: string,
  ) {
    if (job.data.hostSlotAt !== undefined) {
      const { hostSlotAt: _, ...data } = job.data;
      await job.updateData(data);
      return;
    }
    if (!token) return;
    const waitMs = await this.hostLimiter.reserve(new URL(url).hostname);
    if (waitMs <= 0) return;
    const at = Date.now() + waitMs;
    await job.updateData({ ...job.data, hostSlotAt: at });
    await job.moveToDelayed(at, token);
    throw new DelayedError();
  }

  private async readRawFile(key: string): Promise<Buffer> {
    let file;
    try {
      file = await this.rawDisk.get(key);
    } catch (error) {
      if (error instanceof StorageFileNotFoundError)
        throw new StoredFileNotFoundError(key);
      throw error;
    }
    const maxBytes = this.config.get('AUDIO_IMPORT_MAX_BYTES', { infer: true });
    if (file.size > maxBytes) {
      file.body.destroy();
      throw new InvalidAudioError(
        `Audio file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`,
      );
    }
    return Buffer.concat(await file.body.toArray());
  }

  private async handleFailure(
    job: Job<AudioImportJobData>,
    error: unknown,
  ): Promise<never> {
    if (error instanceof DelayedError) throw error;
    const { audioId } = job.data;
    const message = error instanceof Error ? error.message : String(error);
    const permanent = isPermanentAudioError(error);
    const lastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    if (permanent || lastAttempt) {
      await this.repo.markFailed(audioId, message);
      this.logger.warn(`Audio ${audioId} failed: ${message}`);
      throw permanent ? new UnrecoverableError(message) : error;
    }
    throw error;
  }
}

/** Errors another attempt cannot fix. */
export function isPermanentAudioError(error: unknown): boolean {
  if (error instanceof DownloadError) return !error.retryable;
  return (
    error instanceof InvalidAudioError ||
    error instanceof StoredFileNotFoundError
  );
}
