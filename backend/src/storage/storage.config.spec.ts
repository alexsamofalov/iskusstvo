import { S3Disk } from '@nestjs/storage';
import { configService } from '../../test/helpers/env.js';
import {
  createStorageOptions,
  PUBLIC_DISK,
  RAW_DISK,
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
});
