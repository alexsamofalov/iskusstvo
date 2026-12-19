import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import {
  safeDownload,
  type DownloadOptions,
  type DownloadResult,
} from '../uploads/safe-download.js';

/** Injectable wrapper around `safeDownload` with limits from config (replaceable in tests). */
@Injectable()
export class ImageDownloader {
  private readonly options: DownloadOptions;

  constructor(config: ConfigService<Env, true>) {
    this.options = {
      maxBytes: config.get('IMAGE_IMPORT_MAX_BYTES', { infer: true }),
      timeoutMs: config.get('IMAGE_IMPORT_TIMEOUT_MS', { infer: true }),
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
