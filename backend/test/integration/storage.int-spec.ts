import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Storage, type StorageDisk } from '@nestjs/storage';
import { CoreModule } from '../../src/core.module.js';
import { PUBLIC_CACHE_CONTROL } from '../../src/uploads/uploads.constants.js';
import { PUBLIC_DISK, RAW_DISK } from '../../src/storage/storage.config.js';
import { toInternalS3Url } from '../helpers/services.js';

describe('S3 storage (RustFS)', () => {
  let app: INestApplicationContext;
  let publicDisk: StorageDisk;
  let rawDisk: StorageDisk;
  const key = `it/${Date.now()}/file`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule],
    }).compile();
    app = await moduleRef.init();
    const storage = app.get(Storage);
    publicDisk = storage.disk(PUBLIC_DISK);
    rawDisk = storage.disk(RAW_DISK);
  });

  afterAll(async () => {
    await publicDisk?.delete(`${key}.avif`).catch(() => undefined);
    await rawDisk?.delete(`${key}.jpg`).catch(() => undefined);
    await app?.close();
  });

  it('writes public objects that anonymous clients can read, with caching headers', async () => {
    const body = Buffer.from('fake-avif-bytes');
    await publicDisk.put(`${key}.avif`, body, {
      contentType: 'image/avif',
      cacheControl: PUBLIC_CACHE_CONTROL,
    });

    const publicUrl = publicDisk.url(`${key}.avif`);
    expect(publicUrl).toBe(
      `${process.env.S3_PUBLIC_ENDPOINT}/${process.env.S3_BUCKET}/public/${key}.avif`,
    );

    const res = await fetch(toInternalS3Url(publicUrl)); // no credentials
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/avif');
    expect(res.headers.get('cache-control')).toBe(PUBLIC_CACHE_CONTROL);
    expect(Buffer.from(await res.arrayBuffer()).equals(body)).toBe(true);
  });

  it('keeps raw originals private (anonymous read is denied)', async () => {
    await rawDisk.put(`${key}.jpg`, Buffer.from('original'), {
      contentType: 'image/jpeg',
    });
    expect(await rawDisk.exists(`${key}.jpg`)).toBe(true);

    const internal = `${process.env.S3_ENDPOINT}/${process.env.S3_BUCKET}/raw/${key}.jpg`;
    const res = await fetch(internal);
    expect(res.status).toBe(403);
  });

  it('separates the disks by prefix', async () => {
    await rawDisk.put(`${key}.jpg`, Buffer.from('original'));
    expect(await publicDisk.exists(`${key}.jpg`)).toBe(false);
  });
});
