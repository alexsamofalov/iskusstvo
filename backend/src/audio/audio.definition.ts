import { audioUploads, type AudioUpload } from '../db/schema/index.js';
import { createMediaImport } from '../uploads/media-import.js';
import type { MediaRule } from '../uploads/safe-download.js';
import { probeMp3, type Mp3Info } from './audio-probe.js';
import {
  AUDIO_CONTENT_TYPE,
  AUDIO_IMPORT_QUEUE,
  AUDIO_IMPORT_REQUESTED,
  audioDedupId,
  audioKey,
} from './audio.constants.js';

/**
 * mp3 under the names servers use for it. octet-stream too: plenty of file hosts send it,
 * and the bytes are checked anyway (probeMp3).
 */
export const MP3_MEDIA: MediaRule = {
  accept: 'audio/mpeg, audio/*;q=0.8, */*;q=0.1',
  allows: (type) =>
    [
      'audio/mpeg',
      'audio/mp3',
      'audio/mpeg3',
      'audio/x-mp3',
      'audio/x-mpeg',
      'application/octet-stream',
    ].includes(type),
  noun: 'Audio file',
  description: 'an mp3 file',
};

/** The mp3 import: the shared pipeline (src/uploads/media-import.ts) plus what is mp3-only. */
export const audioImport = createMediaImport<Mp3Info, AudioUpload>({
  name: 'Audio',
  table: audioUploads,
  queue: AUDIO_IMPORT_QUEUE,
  topic: AUDIO_IMPORT_REQUESTED,
  idKey: 'audioId',
  dedupId: audioDedupId,
  media: MP3_MEDIA,
  rights: true,
  settings: {
    maxBytes: 'AUDIO_IMPORT_MAX_BYTES',
    timeoutMs: 'AUDIO_IMPORT_TIMEOUT_MS',
    attempts: 'AUDIO_IMPORT_ATTEMPTS',
    backoffMs: 'AUDIO_IMPORT_BACKOFF_MS',
    concurrency: 'AUDIO_WORKER_CONCURRENCY',
  },
  probe: probeMp3,
  key: (id, body) => audioKey(id, body),
  contentType: () => AUDIO_CONTENT_TYPE,
  describe: (info) => `${(info.durationMs / 1000).toFixed(1)} s`,
});

/** The entry point for importing mp3 files (API, CLI). Inject it with @Inject(AudioService). */
export const AudioService = audioImport.Service;
export type AudioService = InstanceType<typeof AudioService>;
