import type {
  AudioUpload,
  DocumentUpload,
  ImageUpload,
} from '../../src/db/schema/index.js';

export function imageRow(overrides: Partial<ImageUpload> = {}): ImageUpload {
  const now = new Date('2026-12-17T10:00:00Z');
  return {
    id: '0193f000-0000-7000-8000-000000000001',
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
    license: null,
    credit: null,
    sourcePageUrl: null,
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

export function audioRow(overrides: Partial<AudioUpload> = {}): AudioUpload {
  const now = new Date('2026-12-17T10:00:00Z');
  return {
    id: '0193f000-0000-7000-8000-0000000000a1',
    originalUrl: 'https://example.com/song.mp3',
    dateAdd: now,
    status: 'pending',
    error: null,
    contentSha256: null,
    sizeBytes: null,
    durationMs: null,
    bitrate: null,
    sampleRate: null,
    channels: null,
    license: null,
    credit: null,
    sourcePageUrl: null,
    file: null,
    updatedAt: now,
    ...overrides,
  };
}

export function documentRow(
  overrides: Partial<DocumentUpload> = {},
): DocumentUpload {
  const now = new Date('2026-12-17T10:00:00Z');
  return {
    id: '0193f000-0000-7000-8000-0000000000b1',
    originalUrl: 'https://example.com/book.pdf',
    dateAdd: now,
    status: 'pending',
    error: null,
    contentSha256: null,
    sizeBytes: null,
    format: null,
    pageCount: null,
    wordCount: null,
    file: null,
    license: null,
    credit: null,
    sourcePageUrl: null,
    updatedAt: now,
    ...overrides,
  };
}
