import { validRawEnv } from '../../test/helpers/env.js';
import { envSchema, parseEnv } from './env.js';
import { redisConnectionFromUrl } from './redis.js';

describe('parseEnv', () => {
  it('applies defaults', () => {
    const env = parseEnv(validRawEnv());
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      S3_REGION: 'us-east-1',
      S3_FORCE_PATH_STYLE: true,
      IMAGE_WORKER_CONCURRENCY: 2,
      IMAGE_IMPORT_MAX_BYTES: 200 * 1024 * 1024,
      IMAGE_ORIGINAL_MAX_BYTES: 5 * 1024 * 1024,
      IMAGE_IMPORT_TIMEOUT_MS: 30_000,
      IMAGE_IMPORT_MAX_REDIRECTS: 3,
      IMAGE_IMPORT_ATTEMPTS: 3,
      IMAGE_IMPORT_BACKOFF_MS: 10_000,
      IMAGE_IMPORT_ALLOW_PRIVATE_HOSTS: false,
      IMAGE_MAINTENANCE_EVERY_MS: 600_000,
    });
  });

  it('coerces numbers and booleans from strings', () => {
    const env = parseEnv({
      ...validRawEnv(),
      PORT: '8080',
      IMAGE_WORKER_CONCURRENCY: '4',
      S3_FORCE_PATH_STYLE: 'false',
      IMAGE_IMPORT_ALLOW_PRIVATE_HOSTS: '1',
    });
    expect(env.PORT).toBe(8080);
    expect(env.IMAGE_WORKER_CONCURRENCY).toBe(4);
    expect(env.S3_FORCE_PATH_STYLE).toBe(false); // not the z.coerce.boolean("false") === true trap
    expect(env.IMAGE_IMPORT_ALLOW_PRIVATE_HOSTS).toBe(true);
  });

  it('reports every invalid variable at once', () => {
    const raw: Record<string, string | undefined> = validRawEnv();
    delete raw.DATABASE_URL;
    let message = '';
    try {
      parseEnv({
        ...raw,
        REDIS_URL: 'http://nope',
        ADMIN_API_KEY: 'short',
        PORT: '-1',
      });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/^Invalid environment configuration:/);
    for (const key of ['DATABASE_URL', 'REDIS_URL', 'ADMIN_API_KEY', 'PORT']) {
      expect(message).toContain(`${key}:`);
    }
  });

  it.each([
    ['DATABASE_URL', 'mysql://u:p@h/db'],
    ['REDIS_URL', 'not a url'],
    ['S3_ENDPOINT', 'nope'],
    ['S3_BUCKET', 'ab'],
    ['S3_FORCE_PATH_STYLE', 'yes'],
    ['IMAGE_WORKER_CONCURRENCY', '0'],
    ['IMAGE_IMPORT_MAX_REDIRECTS', '11'],
    ['NODE_ENV', 'staging'],
  ])('rejects invalid %s=%s', (key, value) => {
    expect(() => parseEnv({ ...validRawEnv(), [key]: value })).toThrow(key);
  });

  it('enriches in English unless told more languages', () => {
    expect(parseEnv(validRawEnv()).ENRICH_LOCALES).toEqual(['en']);
    expect(
      parseEnv({ ...validRawEnv(), ENRICH_LOCALES: 'en, ru' }).ENRICH_LOCALES,
    ).toEqual(['en', 'ru']);
    expect(() =>
      parseEnv({ ...validRawEnv(), ENRICH_LOCALES: 'English' }),
    ).toThrow('ENRICH_LOCALES');
  });

  it('accepts postgres:// and rediss:// schemes', () => {
    expect(() =>
      parseEnv({
        ...validRawEnv(),
        DATABASE_URL: 'postgres://u:p@h/db',
        REDIS_URL: 'rediss://h:6380',
      }),
    ).not.toThrow();
  });

  it('exposes the schema for documentation/tooling', () => {
    expect(Object.keys(envSchema.shape)).toContain('ADMIN_API_KEY');
  });
});

describe('redisConnectionFromUrl', () => {
  it('parses host, default port and db 0', () => {
    expect(redisConnectionFromUrl('redis://redis')).toEqual({
      host: 'redis',
      port: 6379,
      db: 0,
    });
  });

  it('parses port, db, credentials and TLS', () => {
    expect(
      redisConnectionFromUrl('rediss://user:p%40ss@cache.example.com:6380/2'),
    ).toEqual({
      host: 'cache.example.com',
      port: 6380,
      db: 2,
      username: 'user',
      password: 'p@ss',
      tls: {},
    });
  });

  it('accepts a password without username', () => {
    expect(
      redisConnectionFromUrl('redis://:secret@redis:6379/1'),
    ).toMatchObject({
      password: 'secret',
      db: 1,
    });
  });

  it('rejects an invalid database index', () => {
    expect(() => redisConnectionFromUrl('redis://redis/abc')).toThrow(
      /Invalid Redis database/,
    );
  });
});

describe('mail settings', () => {
  it('sends through Mailpit by default and needs a key for Resend', () => {
    expect(parseEnv(validRawEnv())).toMatchObject({
      MAIL_TRANSPORT: 'smtp',
      MAIL_FROM: 'pagesiq <hello@pagesiq.com>',
    });
    expect(() =>
      parseEnv({
        ...validRawEnv(),
        MAIL_TRANSPORT: 'resend',
        RESEND_API_KEY: '',
      }),
    ).toThrow(/RESEND_API_KEY: Required when MAIL_TRANSPORT=resend/);
    expect(
      parseEnv({
        ...validRawEnv(),
        MAIL_TRANSPORT: 'resend',
        RESEND_API_KEY: 're_x',
      }).RESEND_API_KEY,
    ).toBe('re_x');
  });
});
