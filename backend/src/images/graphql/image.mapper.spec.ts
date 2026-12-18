import { InMemoryDisk } from '@nestjs/storage';
import { imageRow, readyRow } from '../../../test/helpers/rows.js';
import { decodeCursor, encodeCursor, toImageModel } from './image.mapper.js';
import { ImageSource, ImageStatus } from './image.model.js';

describe('toImageModel', () => {
  const disk = new InMemoryDisk({ publicUrl: 'https://s3.test/media/public/' });

  it('maps a ready row with public URLs for every variant', () => {
    const model = toImageModel(readyRow(), disk);
    expect(model).toMatchObject({
      status: 'ready',
      width: 3200,
      height: 2000,
      ratio: 1.6,
      dominantColor: '#336699',
      placeholder: 'HBkSHYSIeHiPiHh8eJd4eTN0EEQG',
      duplicateOfId: null,
      urls: {
        image: 'https://s3.test/media/public/images/x/image.0000000a.avif',
        social: 'https://s3.test/media/public/images/x/social.0000000a.jpg',
        desktopThumb:
          'https://s3.test/media/public/images/x/desktop.0000000a.avif',
        mobileThumb:
          'https://s3.test/media/public/images/x/mobile.0000000a.avif',
      },
    });
  });

  it('never exposes the raw original', () => {
    const model = toImageModel(readyRow(), disk);
    expect(JSON.stringify(model)).not.toContain('original.jpg');
    expect(model).not.toHaveProperty('rawImage');
  });

  it.each(['pending', 'processing', 'failed'] as const)(
    'has no URLs while %s',
    (status) => {
      // Even if keys exist (e.g. a re-import of a previously processed row), only ready rows link.
      const model = toImageModel(readyRow({ status }), disk);
      expect(model.urls).toEqual({
        image: undefined,
        social: undefined,
        desktopThumb: undefined,
        mobileThumb: undefined,
      });
    },
  );

  it('copies error and nullable fields', () => {
    const model = toImageModel(
      imageRow({ status: 'failed', error: 'HTTP 404' }),
      disk,
    );
    expect(model).toMatchObject({
      error: 'HTTP 404',
      width: null,
      ratio: null,
    });
  });

  it('maps an upload: source UPLOAD, no URL', () => {
    const model = toImageModel(
      imageRow({ source: 'upload', originalUrl: null }),
      disk,
    );
    expect(model).toMatchObject({ source: 'upload', originalUrl: null });
    expect(ImageSource).toEqual({ URL: 'url', UPLOAD: 'upload' });
  });

  it('registers GraphQL enum values for every DB status', () => {
    expect(ImageStatus).toEqual({
      AWAITING_UPLOAD: 'awaiting_upload',
      PENDING: 'pending',
      PROCESSING: 'processing',
      READY: 'ready',
      FAILED: 'failed',
    });
  });
});

describe('list cursors', () => {
  const row = {
    dateAdd: new Date('2026-12-17T10:00:00.123Z'),
    id: '0193f000-0000-7000-8000-000000000001',
  };

  it('round-trips date (with milliseconds) and id', () => {
    const cursor = encodeCursor(row);
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/); // URL-safe, opaque
    expect(decodeCursor(cursor)).toEqual(row);
  });

  it.each([
    ['garbage', 'not a cursor'],
    ['no id', Buffer.from('2026-12-17T10:00:00Z').toString('base64url')],
    ['bad id', Buffer.from('2026-12-17T10:00:00Z|nope').toString('base64url')],
    ['bad date', Buffer.from(`yesterday|${row.id}`).toString('base64url')],
    [
      'extra parts',
      Buffer.from(`2026-12-17T10:00:00Z|${row.id}|x`).toString('base64url'),
    ],
  ])('rejects %s', (_name, cursor) => {
    expect(decodeCursor(cursor)).toBeUndefined();
  });
});
