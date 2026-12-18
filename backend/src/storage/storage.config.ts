import { ConfigService } from '@nestjs/config';
import { S3Disk, StorageModuleOptions } from '@nestjs/storage';
import type { Env } from '../config/env.js';

/** Public derivatives (AVIF/JPEG), readable anonymously via the bucket policy on `public/*`. */
export const PUBLIC_DISK = 'public';
/** Untouched originals, never exposed. */
export const RAW_DISK = 'raw';
/**
 * The raw disk again, seen from the clients' side: only signs upload URLs, which are computed
 * locally (no request). A signature covers the host, so it must be the host clients reach
 * (https://s3.<domain>), not the internal endpoint (http://s3:9000) the other disks use.
 */
export const UPLOAD_SIGNER_DISK = 'upload-signer';

export const PUBLIC_PREFIX = 'public/';
export const RAW_PREFIX = 'raw/';

export function createStorageOptions(
  config: ConfigService<Env, true>,
): StorageModuleOptions {
  const bucket = config.get('S3_BUCKET', { infer: true });
  const s3 = {
    bucket,
    endpoint: config.get('S3_ENDPOINT', { infer: true }),
    region: config.get('S3_REGION', { infer: true }),
    forcePathStyle: config.get('S3_FORCE_PATH_STYLE', { infer: true }),
    credentials: {
      accessKeyId: config.get('S3_ACCESS_KEY', { infer: true }),
      secretAccessKey: config.get('S3_SECRET_KEY', { infer: true }),
    },
  };
  const publicBase = config
    .get('S3_PUBLIC_ENDPOINT', { infer: true })
    .replace(/\/+$/, '');
  const uploadEndpoint =
    config.get('S3_UPLOAD_ENDPOINT', { infer: true }) ?? publicBase;

  return {
    default: PUBLIC_DISK,
    disks: {
      [PUBLIC_DISK]: new S3Disk({
        ...s3,
        prefix: PUBLIC_PREFIX,
        publicUrl: `${publicBase}/${bucket}/${PUBLIC_PREFIX}`,
      }),
      [RAW_DISK]: new S3Disk({ ...s3, prefix: RAW_PREFIX }),
      [UPLOAD_SIGNER_DISK]: new S3Disk({
        ...s3,
        endpoint: uploadEndpoint,
        prefix: RAW_PREFIX,
      }),
    },
  };
}
