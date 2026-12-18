import { createHash } from 'node:crypto';

export const IMAGE_IMPORT_QUEUE = 'image-import';
export const IMAGE_IMPORT_JOB = 'import';

export const IMAGE_MAINTENANCE_QUEUE = 'image-maintenance';
export const RECOVER_STALE_JOB = 'recover-stale';
export const RECOVER_STALE_SCHEDULER_ID = 'recover-stale-imports';

/** A `pending` row this old without progress is re-queued (e.g. the enqueue after INSERT failed). */
export const STALE_PENDING_MS = 5 * 60 * 1000;
/** A `processing` row this old is assumed abandoned (worker crashed mid-job). */
export const STALE_PROCESSING_MS = 30 * 60 * 1000;

/**
 * An upload still awaiting its file this long after its URL expired is abandoned: the row and
 * any partial file are removed by the maintenance job.
 */
export const ABANDONED_UPLOAD_GRACE_MS = 60 * 60 * 1000;

export const PUBLIC_CACHE_CONTROL = 'public, max-age=31536000, immutable';

export interface ImageImportJobData {
  imageId: string;
  /** Re-run the pipeline for an image that is already ready (e.g. after tuning quality). */
  force?: boolean;
  /** Set while the job waits for its reserved per-host download slot. */
  hostSlotAt?: number;
  /** How often the job was parked for a source's Retry-After (capped). */
  retryAfterDelays?: number;
}

/**
 * BullMQ deduplication id: while a job for this image is waiting, delayed (between retries)
 * or running, adding another one is a no-op. Released when the job completes or fails.
 */
export const importDedupId = (imageId: string) => `image-${imageId}`;

/** Outbox topic: "queue the import of this image", committed together with the row. */
export const IMAGE_IMPORT_REQUESTED = 'image.import-requested';

/**
 * Where a client's upload lands on the raw disk, before the worker processes it. Deleted once
 * the image is ready (the original is then copied under `rawKey`) or cannot be processed.
 */
export const uploadKey = (id: string) => `incoming/${id}`;

/** Upload types the pipeline accepts (SVG is refused: vector, and a script carrier). */
export const UPLOAD_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
  'image/tiff',
] as const;

/** Key of the untouched original on the private disk (never cached publicly, so not versioned). */
export const rawKey = (id: string, ext: string) =>
  `images/${id}/original.${ext}`;

export type VariantName = 'image' | 'desktop' | 'mobile' | 'social';

/** First 8 hex chars of the SHA-256 of the encoded file: changes whenever the bytes do. */
export const contentVersion = (body: Uint8Array) =>
  createHash('sha256').update(body).digest('hex').slice(0, 8);

/**
 * Public variant key, versioned by content: `images/{id}/desktop.1a2b3c4d.avif`.
 * Public files are cached `immutable` for a year, so new bytes must get a new URL —
 * a reprocess never fights browser or CDN caches.
 */
export const variantKey = (id: string, name: VariantName, body: Uint8Array) =>
  `images/${id}/${name}.${contentVersion(body)}.${name === 'social' ? 'jpg' : 'avif'}`;

/** Injection token for "now", so time-based logic is testable. */
export const CLOCK = Symbol('CLOCK');
export interface Clock {
  now(): Date;
}
export const systemClock: Clock = { now: () => new Date() };
