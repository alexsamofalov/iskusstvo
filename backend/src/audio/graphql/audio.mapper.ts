import type { StorageDisk } from '@nestjs/storage';
import type { AudioUpload } from '../../db/schema/index.js';
import type { AudioModel } from './audio.model.js';

/** DB row → GraphQL model; the S3 key becomes the public URL once the file is ready. */
export function toAudioModel(
  row: AudioUpload,
  publicDisk: StorageDisk,
): AudioModel {
  return {
    id: row.id,
    originalUrl: row.originalUrl,
    dateAdd: row.dateAdd,
    status: row.status,
    error: row.error,
    url: row.status === 'ready' && row.file ? publicDisk.url(row.file) : null,
    durationMs: row.durationMs,
    bitrate: row.bitrate,
    sampleRate: row.sampleRate,
    channels: row.channels,
    sizeBytes: row.sizeBytes,
    license: row.license,
    credit: row.credit,
    sourcePageUrl: row.sourcePageUrl,
  };
}
