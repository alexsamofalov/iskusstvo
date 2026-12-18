import { ConfigService } from '@nestjs/config';
import { parseEnv, type Env } from '../../src/config/env.js';

/** A complete, valid raw environment for unit tests. */
export const validRawEnv = (): Record<string, string> => ({
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  S3_ENDPOINT: 'http://s3:9000',
  S3_PUBLIC_ENDPOINT: 'https://s3.iskusstvo.test',
  S3_BUCKET: 'media',
  S3_ACCESS_KEY: 'access',
  S3_SECRET_KEY: 'secret',
  ADMIN_API_KEY: 'unit-test-admin-key-123',
});

/** A real ConfigService over a validated env, for unit tests. */
export function configService(
  overrides: Record<string, string> = {},
): ConfigService<Env, true> {
  const env = parseEnv({ ...validRawEnv(), ...overrides });
  return new ConfigService<Env, true>(
    env as unknown as Record<string, unknown> as Env,
  );
}
