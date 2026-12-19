import { createHash } from 'node:crypto';

export const AUDIO_IMPORT_QUEUE = 'audio-import';
export const AUDIO_IMPORT_JOB = 'import';

/** Outbox topic: "queue the import of this audio file", committed together with the row. */
export const AUDIO_IMPORT_REQUESTED = 'audio.import-requested';

export interface AudioImportJobData {
  audioId: string;
  /** Set while the job waits for its reserved per-host download slot. */
  hostSlotAt?: number;
}

/** BullMQ deduplication id: one unfinished job per audio file. */
export const audioDedupId = (audioId: string) => `audio-${audioId}`;

/**
 * Public key, versioned by content: `audio/{id}/track.1a2b3c4d.mp3`. Public files are cached
 * `immutable` for a year, so other bytes must get another URL.
 */
export const audioKey = (id: string, body: Uint8Array) =>
  `audio/${id}/track.${createHash('sha256').update(body).digest('hex').slice(0, 8)}.mp3`;

export const AUDIO_CONTENT_TYPE = 'audio/mpeg';
