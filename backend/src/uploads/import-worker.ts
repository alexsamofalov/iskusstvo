import type { Logger } from '@nestjs/common';
import { StorageFileNotFoundError, type StorageDisk } from '@nestjs/storage';
import { DelayedError, UnrecoverableError, type Job } from 'bullmq';
import type { HostRateLimiter } from './host-rate-limiter.js';

/** The job data every file import carries while it waits for a download slot. */
export interface HostSlotData {
  hostSlotAt?: number;
}

/** The file to import is not in storage (any more): another attempt can't help. */
export class StoredFileNotFoundError extends Error {
  constructor(key: string) {
    super(`File not found in storage: raw/${key}`);
    this.name = 'StoredFileNotFoundError';
  }
}

/**
 * Spaces out downloads per source host, across all workers and all kinds of files (see
 * HostRateLimiter). When the host is busy, the job is parked until its slot (DelayedError:
 * not a failed attempt) and remembers that the slot is already reserved.
 */
export async function waitForHostSlot<D extends HostSlotData>(
  job: Job<D>,
  token: string | undefined,
  url: string,
  limiter: HostRateLimiter,
): Promise<void> {
  if (job.data.hostSlotAt !== undefined) {
    // Woken up for the slot reserved earlier: go, and forget it so a later retry queues again.
    const { hostSlotAt: _, ...data } = job.data;
    await job.updateData(data as D);
    return;
  }
  if (!token) return; // not running inside a BullMQ worker (can't be delayed)
  const waitMs = await limiter.reserve(new URL(url).hostname);
  if (waitMs <= 0) return;
  const at = Date.now() + waitMs;
  await job.updateData({ ...job.data, hostSlotAt: at });
  await job.moveToDelayed(at, token);
  throw new DelayedError();
}

/**
 * Reads a file someone put into our bucket's raw/ area, with the same size limit as downloads.
 * @throws StoredFileNotFoundError when it is not there; `tooLarge()` when it is too big
 */
export async function readRawFile(
  rawDisk: StorageDisk,
  key: string,
  maxBytes: number,
  tooLarge: (maxBytes: number) => Error,
): Promise<Buffer> {
  let file;
  try {
    file = await rawDisk.get(key);
  } catch (error) {
    if (error instanceof StorageFileNotFoundError)
      throw new StoredFileNotFoundError(key);
    throw error;
  }
  if (file.size > maxBytes) {
    file.body.destroy();
    throw tooLarge(maxBytes);
  }
  return Buffer.concat(await file.body.toArray());
}

/**
 * Ends a failed attempt: a permanent error, or the last attempt, marks the row failed (and
 * UnrecoverableError keeps BullMQ from spending the remaining attempts); anything else is
 * rethrown for the queue to retry with backoff. A DelayedError just passes through.
 */
export async function failJob(options: {
  job: Job;
  error: unknown;
  isPermanent: (error: unknown) => boolean;
  markFailed: (message: string) => Promise<void>;
  logger: Pick<Logger, 'warn'>;
  label: string;
}): Promise<never> {
  const { job, error, isPermanent, markFailed, logger, label } = options;
  if (error instanceof DelayedError) throw error;
  const message = error instanceof Error ? error.message : String(error);
  const permanent = isPermanent(error);
  const lastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
  if (permanent || lastAttempt) {
    await markFailed(message);
    logger.warn(`${label} failed: ${message}`);
    throw permanent ? new UnrecoverableError(message) : error;
  }
  throw error;
}
