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
      configService({ IMAGE_HOST_RATE_PER_SEC: '4', IMAGE_HOST_RATES: '' }),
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

  it('pauses a host: its next slot waits at least that long', async () => {
    const limiter = new HostRateLimiter(
      configService({ IMAGE_HOST_RATES: '' }),
    );
    const redis = (
      limiter as unknown as {
        redis: { eval: (...a: unknown[]) => Promise<unknown> };
      }
    ).redis;
    const evalSpy = vi.spyOn(redis, 'eval').mockResolvedValue(0);
    await limiter.pause('Upload.Wikimedia.org', 60_000);
    await limiter.pause('upload.wikimedia.org', 0);
    expect(evalSpy).toHaveBeenCalledTimes(1);
    expect(evalSpy).toHaveBeenCalledWith(
      expect.stringContaining("'PX', ms"),
      2,
      'image-import:host-rate:upload.wikimedia.org',
      'image-import:host-rate:upload.wikimedia.org:paused',
      60_000,
    );
  });

  it('tells how long a host is still paused', async () => {
    const limiter = new HostRateLimiter(
      configService({ IMAGE_HOST_RATES: '' }),
    );
    const redis = (
      limiter as unknown as { redis: { pttl: (k: string) => Promise<number> } }
    ).redis;
    const pttl = vi
      .spyOn(redis, 'pttl')
      .mockResolvedValueOnce(42_000)
      .mockResolvedValueOnce(-2);
    await expect(limiter.pausedFor('upload.wikimedia.org')).resolves.toBe(
      42_000,
    );
    await expect(limiter.pausedFor('upload.wikimedia.org')).resolves.toBe(0);
    expect(pttl).toHaveBeenCalledWith(
      'image-import:host-rate:upload.wikimedia.org:paused',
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

  it('gives a host its own rate (Wikimedia by default)', async () => {
    const limiter = new HostRateLimiter(
      configService({ IMAGE_HOST_RATE_PER_SEC: '4' }),
    );
    const redis = (
      limiter as unknown as {
        redis: { eval: (...a: unknown[]) => Promise<unknown> };
      }
    ).redis;
    const evalSpy = vi.spyOn(redis, 'eval').mockResolvedValue(0);

    await limiter.reserve('thumb.wikimedia.org');
    await limiter.reserve('example.com');
    expect(evalSpy.mock.calls.map((c) => c[3])).toEqual([2000, 250]);
  });

  it('refuses a malformed host rate', () => {
    expect(() =>
      configService({ IMAGE_HOST_RATES: 'example.com=fast' }),
    ).toThrow('Bad host rate');
  });
});
