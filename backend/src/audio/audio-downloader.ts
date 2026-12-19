import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import {
  safeDownload,
  type DownloadOptions,
  type DownloadResult,
  type MediaRule,
} from '../uploads/safe-download.js';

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

/** safeDownload with the audio limits; the network rules are shared with images. */
@Injectable()
export class AudioDownloader {
  private readonly options: DownloadOptions;

  constructor(config: ConfigService<Env, true>) {
    this.options = {
      media: MP3_MEDIA,
      maxBytes: config.get('AUDIO_IMPORT_MAX_BYTES', { infer: true }),
      timeoutMs: config.get('AUDIO_IMPORT_TIMEOUT_MS', { infer: true }),
      maxRedirects: config.get('IMAGE_IMPORT_MAX_REDIRECTS', { infer: true }),
      userAgent: config.get('IMAGE_IMPORT_USER_AGENT', { infer: true }),
      allowPrivateHosts: config.get('IMAGE_IMPORT_ALLOW_PRIVATE_HOSTS', {
        infer: true,
      }),
    };
  }

  download(url: string): Promise<DownloadResult> {
    return safeDownload(url, this.options);
  }
}
