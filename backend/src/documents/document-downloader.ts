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
 * pdf and epub under the names servers use for them. octet-stream and zip too: plenty of file
 * hosts send those, and the bytes are checked anyway (probeDocument).
 */
export const DOCUMENT_MEDIA: MediaRule = {
  accept: 'application/pdf, application/epub+zip, */*;q=0.1',
  allows: (type) =>
    [
      'application/pdf',
      'application/x-pdf',
      'application/epub+zip',
      'application/zip',
      'application/octet-stream',
    ].includes(type),
  noun: 'Book file',
  description: 'a pdf or epub file',
};

/** safeDownload with the book file limits; the network rules are shared with images. */
@Injectable()
export class DocumentDownloader {
  private readonly options: DownloadOptions;

  constructor(config: ConfigService<Env, true>) {
    this.options = {
      media: DOCUMENT_MEDIA,
      maxBytes: config.get('DOCUMENT_IMPORT_MAX_BYTES', { infer: true }),
      timeoutMs: config.get('DOCUMENT_IMPORT_TIMEOUT_MS', { infer: true }),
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
