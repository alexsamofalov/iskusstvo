import { configService } from '../../test/helpers/env.js';
import type { HostRateLimiter } from '../uploads/host-rate-limiter.js';
import {
  BLOCKED_PAUSE_MS,
  SourceHttp,
  SourceHttpError,
  SourceThrottledError,
} from './source-http.js';

function setup(attempts = '3') {
  const limiter = {
    reserve: vi.fn().mockResolvedValue(0),
    pause: vi.fn().mockResolvedValue(undefined),
    pausedFor: vi.fn().mockResolvedValue(0),
  };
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

  it('pauses the host for every worker when its firewall answers 403', async () => {
    const { http, limiter } = setup();
    const fetch = vi
      .fn()
      .mockResolvedValue(response(403, '', { server: 'cloudflare' }));
    vi.stubGlobal('fetch', fetch);

    const error = await http.json('https://api.example.org/x').catch((e) => e);
    expect(error).toBeInstanceOf(SourceThrottledError);
    expect(error).toMatchObject({
      status: 403,
      retryAfterMs: BLOCKED_PAUSE_MS,
    });
    expect(fetch).toHaveBeenCalledTimes(1); // not retried in place
    expect(limiter.pause).toHaveBeenCalledWith(
      'api.example.org',
      BLOCKED_PAUSE_MS,
      'api',
    );
  });

  it('knows the firewalls whose 403 is a block, and leaves a plain 403 alone', async () => {
    const { http, limiter } = setup();
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response(403, '', { 'x-cdn': 'Imperva' }))
      .mockResolvedValueOnce(response(403));
    vi.stubGlobal('fetch', fetch);
    await expect(http.json('https://met.example.org/x')).rejects.toBeInstanceOf(
      SourceThrottledError,
    );
    const plain = await http
      .json('https://other.example.org/x')
      .catch((e) => e);
    expect(plain).not.toBeInstanceOf(SourceThrottledError);
    expect(plain).toMatchObject({ status: 403, retryable: false });
    expect(limiter.pause).toHaveBeenCalledTimes(1);
  });

  it('keeps off a paused host without asking it', async () => {
    const { http, limiter } = setup();
    limiter.pausedFor.mockResolvedValue(42_000);
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);

    await expect(http.json('https://api.example.org/x')).rejects.toMatchObject({
      name: 'SourceThrottledError',
      retryAfterMs: 42_000,
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(limiter.pausedFor).toHaveBeenCalledWith('api.example.org', 'api');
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

  it('streams a large body as text, retrying the request', async () => {
    const { http } = setup();
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response(503))
      .mockResolvedValueOnce(response(200, 'a,b\n1,ü'));
    vi.stubGlobal('fetch', fetch);
    let text = '';
    for await (const chunk of http.chunks('https://raw.example.org/x.csv'))
      text += chunk;
    expect(text).toBe('a,b\n1,ü');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('rejects a body that is not JSON', async () => {
    const { http } = setup();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, '<html>')));
    await expect(http.json('https://api.example.org/x')).rejects.toThrow(
      'Not JSON',
    );
  });
});
