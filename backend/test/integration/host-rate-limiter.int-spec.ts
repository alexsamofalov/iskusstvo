import { configService } from '../helpers/env.js';
import { HostRateLimiter } from '../../src/uploads/host-rate-limiter.js';

describe('HostRateLimiter (Redis)', () => {
  // 10/s → one slot every 100 ms per host.
  const limiter = new HostRateLimiter(
    configService({
      IMAGE_HOST_RATE_PER_SEC: '10',
      REDIS_URL: process.env.REDIS_URL!,
    }),
  );
  const host = () =>
    `h${Date.now()}-${Math.random().toString(36).slice(2)}.test`;

  afterAll(() => limiter.onApplicationShutdown());

  it('gives the first request a free slot and spaces the next ones by the interval', async () => {
    const h = host();
    const waits = [];
    for (let i = 0; i < 4; i++) waits.push(await limiter.reserve(h));
    expect(waits[0]).toBe(0);
    // Each reservation is ~100 ms after the previous one (minus the few ms between calls).
    for (let i = 1; i < 4; i++) {
      expect(waits[i]).toBeGreaterThan(i * 100 - 30);
      expect(waits[i]).toBeLessThanOrEqual(i * 100);
    }
  });

  it('is atomic under concurrency: 10 parallel reservations get 10 distinct slots', async () => {
    const h = host();
    const waits = await Promise.all(
      Array.from({ length: 10 }, () => limiter.reserve(h)),
    );
    const slots = waits
      .toSorted((a, b) => a - b)
      .map((w) => Math.round(w / 100));
    expect(slots).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('keeps hosts independent and is case-insensitive', async () => {
    const h = host();
    expect(await limiter.reserve(h)).toBe(0);
    expect(await limiter.reserve(host())).toBe(0); // another host: free
    expect(await limiter.reserve(h.toUpperCase())).toBeGreaterThan(50); // same host
  });

  it('frees the host again once its slots are in the past', async () => {
    const h = host();
    await limiter.reserve(h);
    await new Promise((r) => setTimeout(r, 150));
    expect(await limiter.reserve(h)).toBe(0);
  });
});
