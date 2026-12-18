import type { ImageUpload } from '../../src/db/schema.js';

export function imageRow(overrides: Partial<ImageUpload> = {}): ImageUpload {
  const now = new Date('2026-12-17T10:00:00Z');
  return {
    id: '0193f000-0000-7000-8000-000000000001',
    source: 'url',
    originalUrl: 'https://example.com/painting.jpg',
    dateAdd: now,
    status: 'pending',
    error: null,
    width: null,
    height: null,
    ratio: null,
    dominantColor: null,
    placeholder: null,
    contentSha256: null,
    duplicateOf: null,
    rawImage: null,
    image: null,
    imageSocial: null,
    desktopThumb: null,
    mobileThumb: null,
    updatedAt: now,
    ...overrides,
  };
}

export const readyRow = (overrides: Partial<ImageUpload> = {}) =>
  imageRow({
    status: 'ready',
    width: 3200,
    height: 2000,
    ratio: 1.6,
    dominantColor: '#336699',
    placeholder: 'HBkSHYSIeHiPiHh8eJd4eTN0EEQG',
    contentSha256: 'a'.repeat(64),
    rawImage: 'images/x/original.jpg',
    image: 'images/x/image.0000000a.avif',
    imageSocial: 'images/x/social.0000000a.jpg',
    desktopThumb: 'images/x/desktop.0000000a.avif',
    mobileThumb: 'images/x/mobile.0000000a.avif',
    ...overrides,
  });
