import { configService } from '../../test/helpers/env.js';
import type { HostRateLimiter } from '../uploads/host-rate-limiter.js';
import { SourceHttp, SourceHttpError } from './source-http.js';

function setup(attempts = '3') {
  const limiter = { reserve: vi.fn().mockResolvedValue(0) };
  const http = new SourceHttp(
    configService({
      SCRAPER_HTTP_ATTEMPTS: attempts,
      SCRAPER_USER_AGENT: 'test-agent/1',
    }),
    limiter as unknown as HostRateLimiter,
  );
  return { http, limiter };
}

const response = (
  status: number,
  body = '',
  headers: Record<string, string> = {},
) => new Response(body, { status, headers });

describe('SourceHttp', () => {
  beforeEach(() =>
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 1000 }),
  );
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('sends our user agent, waits for the host slot and parses JSON', async () => {
    const { http, limiter } = setup();
    const fetch = vi.fn().mockResolvedValue(response(200, '{"a":1}'));
    vi.stubGlobal('fetch', fetch);

    await expect(
      http.json('https://api.example.org/x', { intervalMs: 250 }),
    ).resolves.toEqual({ a: 1 });
    expect(limiter.reserve).toHaveBeenCalledWith('api.example.org', {
      intervalMs: 250,
      scope: 'api',
    });
    const [, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(init.headers).toMatchObject({
      'user-agent': 'test-agent/1',
      accept: 'application/json',
    });
  });

  it('posts a form', async () => {
    const { http } = setup();
    const fetch = vi.fn().mockResolvedValue(response(200, 'ok'));
    vi.stubGlobal('fetch', fetch);
    await http.text('https://q.example.org/sparql', {
      form: { query: 'SELECT 1' },
    });
    const [, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect((init.body as URLSearchParams).toString()).toBe('query=SELECT+1');
  });

  it('retries 429 and 5xx, then succeeds', async () => {
    const { http } = setup();
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response(429, '', { 'retry-after': '1' }))
      .mockResolvedValueOnce(response(503))
      .mockResolvedValueOnce(response(200, '[]'));
    vi.stubGlobal('fetch', fetch);
    await expect(http.json('https://api.example.org/x')).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('does not retry a 404, and gives up after the last attempt', async () => {
    const { http } = setup('2');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(404)));
    await expect(http.text('https://api.example.org/x')).rejects.toMatchObject({
      status: 404,
      retryable: false,
    });

    const failing = vi.fn().mockResolvedValue(response(500));
    vi.stubGlobal('fetch', failing);
    await expect(http.text('https://api.example.org/x')).rejects.toBeInstanceOf(
      SourceHttpError,
    );
    expect(failing).toHaveBeenCalledTimes(2);
  });

  it('rejects a body that is not JSON', async () => {
    const { http } = setup();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, '<html>')));
    await expect(http.json('https://api.example.org/x')).rejects.toThrow(
      'Not JSON',
    );
  });
});
