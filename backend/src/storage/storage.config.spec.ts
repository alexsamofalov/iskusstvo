import { S3Disk } from '@nestjs/storage';
import { configService } from '../../test/helpers/env.js';
import {
  createStorageOptions,
  PUBLIC_DISK,
  RAW_DISK,
  UPLOAD_SIGNER_DISK,
} from './storage.config.js';

describe('createStorageOptions', () => {
  it('defines a public and a raw S3 disk, public by default', () => {
    const options = createStorageOptions(configService());
    expect(options.default).toBe(PUBLIC_DISK);
    expect(options.disks?.[PUBLIC_DISK]).toBeInstanceOf(S3Disk);
    expect(options.disks?.[RAW_DISK]).toBeInstanceOf(S3Disk);
  });

  it('builds public URLs from S3_PUBLIC_ENDPOINT, bucket and the public/ prefix', () => {
    const options = createStorageOptions(
      configService({
        S3_PUBLIC_ENDPOINT: 'https://cdn.example.com/',
        S3_BUCKET: 'art',
      }),
    );
    expect(options.disks?.[PUBLIC_DISK].url('images/1/image.avif')).toBe(
      'https://cdn.example.com/art/public/images/1/image.avif',
    );
  });

  it('never exposes public URLs for the raw disk', () => {
    const options = createStorageOptions(configService());
    expect(() =>
      options.disks?.[RAW_DISK].url('images/1/original.jpg'),
    ).toThrow(/publicUrl/);
  });

  it('signs upload URLs for the host clients reach, under raw/incoming', async () => {
    // ConfigService falls back to process.env, which sets this in the test container.
    vi.stubEnv('S3_UPLOAD_ENDPOINT', undefined);
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    const options = createStorageOptions(
      configService({
        S3_ENDPOINT: 'http://s3:9000',
        S3_PUBLIC_ENDPOINT: 'https://s3.example.test',
        S3_BUCKET: 'art',
      }),
    );
    const upload = await options.disks![UPLOAD_SIGNER_DISK].signedUpload(
      'incoming/1',
      { contentType: 'image/png', contentLength: 10 },
    );
    expect(upload.url).toMatch(
      /^https:\/\/s3\.example\.test\/art\/raw\/incoming\/1\?.*X-Amz-Signature=/,
    );
    expect(upload.headers).toEqual({
      'content-type': 'image/png',
      'content-length': '10',
    });
  });

  it('can sign uploads for a separate S3_UPLOAD_ENDPOINT', async () => {
    const options = createStorageOptions(
      configService({ S3_UPLOAD_ENDPOINT: 'http://uploads.internal:9000' }),
    );
    const { url } = await options.disks![UPLOAD_SIGNER_DISK].signedUpload(
      'incoming/1',
      { contentType: 'image/png' },
    );
    expect(url).toMatch(/^http:\/\/uploads\.internal:9000\//);
  });
});
