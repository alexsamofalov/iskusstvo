import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { RAW_PREFIX } from '../storage/storage.config.js';
import { InvalidSourceUrlError } from './url-normalize.js';

/**
 * Recognizes URLs of files already in our own bucket, under `raw/`: originals someone put into
 * S3 directly (S3 console, `aws s3 cp`, their own client) before calling importImage.
 * Such an import reads the file from storage (no HTTP download) and keeps it as the image's
 * original where it is (no copy).
 *
 * Accepted forms (path-style): `${S3_PUBLIC_ENDPOINT}/${bucket}/raw/<key>` and the internal
 * `${S3_ENDPOINT}/${bucket}/raw/<key>`, with or without a query string (e.g. a presigned GET).
 */
@Injectable()
export class StorageSource {
  private readonly bases: URL[];
  private readonly bucketPath: string;
  private readonly publicBase: string;

  constructor(config: ConfigService<Env, true>) {
    const bucket = config.get('S3_BUCKET', { infer: true });
    this.bucketPath = `/${bucket}/`;
    this.bases = [
      new URL(config.get('S3_PUBLIC_ENDPOINT', { infer: true })),
      new URL(config.get('S3_ENDPOINT', { infer: true })),
    ];
    this.publicBase = `${this.bases[0].origin}${this.bucketPath}`;
  }

  /**
   * @returns the key on the raw disk for a URL in our bucket's `raw/` area, or undefined for
   *          any other URL (downloaded as usual)
   * @throws InvalidSourceUrlError for other places in our bucket (public/ holds generated files)
   */
  rawKeyOf(url: string): string | undefined {
    const parsed = new URL(url);
    const ours = this.bases.some(
      (base) =>
        base.origin === parsed.origin &&
        parsed.pathname.startsWith(this.bucketPath),
    );
    if (!ours) return undefined;

    const path = parsed.pathname.slice(this.bucketPath.length);
    if (!path.startsWith(RAW_PREFIX)) {
      throw new InvalidSourceUrlError(
        `Only files under ${RAW_PREFIX} of the bucket can be imported from storage`,
      );
    }
    const key = path
      .slice(RAW_PREFIX.length)
      .split('/')
      .map((segment) => decodeURIComponent(segment))
      .join('/');
    if (key === '' || key.endsWith('/')) {
      throw new InvalidSourceUrlError('The URL names a folder, not a file');
    }
    return key;
  }

  /** One URL per stored file (the unique original_url): public host, no query string. */
  canonicalUrl(rawKey: string): string {
    const path = rawKey
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    return `${this.publicBase}${RAW_PREFIX}${path}`;
  }
}
