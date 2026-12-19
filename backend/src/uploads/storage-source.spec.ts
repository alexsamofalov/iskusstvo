import { configService } from '../../test/helpers/env.js';
import { StorageSource } from './storage-source.js';
import { InvalidSourceUrlError } from './url-normalize.js';

// configService(): S3_PUBLIC_ENDPOINT https://s3.iskusstvo.test, S3_ENDPOINT http://s3:9000, bucket media
const source = new StorageSource(configService());

describe('StorageSource.rawKeyOf', () => {
  it.each([
    ['https://s3.iskusstvo.test/media/raw/uploads/a.jpg', 'uploads/a.jpg'],
    ['http://s3:9000/media/raw/uploads/a.jpg', 'uploads/a.jpg'],
    // a presigned GET: the query string doesn't matter
    ['https://s3.iskusstvo.test/media/raw/a.jpg?X-Amz-Signature=abc', 'a.jpg'],
    // percent-encoding is decoded into the real key
    [
      'https://s3.iskusstvo.test/media/raw/uploads/The%20Great%20Wave.jpg',
      'uploads/The Great Wave.jpg',
    ],
  ])('maps %s to the raw key %s', (url, key) => {
    expect(source.rawKeyOf(url)).toBe(key);
  });

  it.each([
    'https://upload.wikimedia.org/media/raw/a.jpg', // another host
    'https://s3.iskusstvo.test/other-bucket/raw/a.jpg', // another bucket
    'https://s3.iskusstvo.test:8443/media/raw/a.jpg', // another origin (port)
    'http://s3.iskusstvo.test/media/raw/a.jpg', // another origin (scheme)
  ])('leaves other URLs alone (downloaded as usual): %s', (url) => {
    expect(source.rawKeyOf(url)).toBeUndefined();
  });

  it('refuses other places in our bucket: public/ holds generated files', () => {
    expect(() =>
      source.rawKeyOf(
        'https://s3.iskusstvo.test/media/public/images/x/image.avif',
      ),
    ).toThrow(InvalidSourceUrlError);
    expect(() =>
      source.rawKeyOf('https://s3.iskusstvo.test/media/a.jpg'),
    ).toThrow(/Only files under raw\//);
  });

  it('refuses a folder', () => {
    for (const url of [
      'https://s3.iskusstvo.test/media/raw/',
      'https://s3.iskusstvo.test/media/raw/uploads/',
    ]) {
      expect(() => source.rawKeyOf(url)).toThrow(/folder/);
    }
  });
});

describe('StorageSource.canonicalUrl', () => {
  it('builds one public URL per stored file, re-encoding the key', () => {
    expect(source.canonicalUrl('uploads/The Great Wave.jpg')).toBe(
      'https://s3.iskusstvo.test/media/raw/uploads/The%20Great%20Wave.jpg',
    );
  });

  it('round-trips with rawKeyOf', () => {
    const key = 'a/b c/ä#?.jpg';
    expect(source.rawKeyOf(source.canonicalUrl(key))).toBe(key);
  });
});
