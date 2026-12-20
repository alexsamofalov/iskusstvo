import { configService } from '../../test/helpers/env.js';
import { HostRateLimiter } from './host-rate-limiter.js';

describe('HostRateLimiter', () => {
  it('is a no-op without any Redis connection when the rate is 0', async () => {
    const limiter = new HostRateLimiter(
      configService({ IMAGE_HOST_RATE_PER_SEC: '0' }),
    );
    await expect(limiter.reserve('example.com')).resolves.toBe(0);
    await limiter.onApplicationShutdown(); // never connected → nothing to close
  });

  it('runs the reservation script with the interval for the configured rate', async () => {
    const limiter = new HostRateLimiter(
      configService({ IMAGE_HOST_RATE_PER_SEC: '4' }),
    );
    const redis = (
      limiter as unknown as {
        redis: { eval: (...a: unknown[]) => Promise<unknown> };
      }
    ).redis;
    const evalSpy = vi.spyOn(redis, 'eval').mockResolvedValue(250);

    await expect(limiter.reserve('Upload.Wikimedia.org')).resolves.toBe(250);
    expect(evalSpy).toHaveBeenCalledWith(
      expect.stringContaining("redis.call('TIME')"),
      1,
      'image-import:host-rate:upload.wikimedia.org',
      250,
    );
  });

  it('takes another interval and a separate scope per call', async () => {
    const limiter = new HostRateLimiter(
      configService({ IMAGE_HOST_RATE_PER_SEC: '0' }),
    );
    const redis = (
      limiter as unknown as {
        redis: { eval: (...a: unknown[]) => Promise<unknown> };
      }
    ).redis;
    const evalSpy = vi.spyOn(redis, 'eval').mockResolvedValue(0);

    await limiter.reserve('api.artic.edu', { intervalMs: 1000, scope: 'api' });
    expect(evalSpy).toHaveBeenCalledWith(
      expect.any(String),
      1,
      'image-import:host-rate:api:api.artic.edu',
      1000,
    );
  });
});
