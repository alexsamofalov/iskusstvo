import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Env } from '../config/env.js';
import { HostRateLimiter } from '../uploads/host-rate-limiter.js';

export class SourceHttpError extends Error {
  constructor(
    message: string,
    readonly status: number | undefined,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'SourceHttpError';
  }
}

export interface FetchOptions {
  /** Spacing between requests to this host, across all workers (default 1 s). */
  intervalMs?: number;
  headers?: Record<string, string>;
  /** Form-encoded POST body (SPARQL queries are too long for a GET). */
  form?: Record<string, string>;
}

const DEFAULT_INTERVAL_MS = 1000;

/**
 * HTTP for source APIs: our user agent, a deadline, polite spacing per host (shared by every
 * worker through Redis), and retries with backoff for network errors, 429 and 5xx. A 429 or
 * 503 with Retry-After waits as long as the server asks.
 */
@Injectable()
export class SourceHttp {
  private readonly logger = new Logger(SourceHttp.name);
  private readonly userAgent: string;
  private readonly timeoutMs: number;
  private readonly attempts: number;

  constructor(
    config: ConfigService<Env, true>,
    private readonly limiter: HostRateLimiter,
  ) {
    this.userAgent = config.get('SCRAPER_USER_AGENT', { infer: true });
    this.timeoutMs = config.get('SCRAPER_TIMEOUT_MS', { infer: true });
    this.attempts = config.get('SCRAPER_HTTP_ATTEMPTS', { infer: true });
  }

  async json<T = unknown>(url: string, options: FetchOptions = {}): Promise<T> {
    const text = await this.text(url, {
      ...options,
      headers: { accept: 'application/json', ...options.headers },
    });
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new SourceHttpError(`Not JSON from ${url}`, undefined, false);
    }
  }

  async text(url: string, options: FetchOptions = {}): Promise<string> {
    const host = new URL(url).hostname;
    for (let attempt = 1; ; attempt++) {
      const wait = await this.limiter.reserve(host, {
        intervalMs: options.intervalMs ?? DEFAULT_INTERVAL_MS,
        scope: 'api',
      });
      if (wait > 0) await sleep(wait);
      try {
        return await this.once(url, options);
      } catch (error) {
        const retryable =
          !(error instanceof SourceHttpError) || error.retryable;
        if (!retryable || attempt >= this.attempts) throw error;
        const delay =
          (error as { retryAfterMs?: number }).retryAfterMs ??
          2 ** attempt * 1000;
        this.logger.warn(
          `${(error as Error).message}; retry ${attempt}/${this.attempts - 1} in ${delay} ms`,
        );
        await sleep(delay);
      }
    }
  }

  private async once(url: string, options: FetchOptions): Promise<string> {
    const res = await fetch(url, {
      method: options.form ? 'POST' : 'GET',
      headers: {
        'user-agent': this.userAgent,
        ...(options.form
          ? { 'content-type': 'application/x-www-form-urlencoded' }
          : {}),
        ...options.headers,
      },
      body: options.form ? new URLSearchParams(options.form) : undefined,
      signal: AbortSignal.timeout(this.timeoutMs),
      redirect: 'follow',
    });
    if (res.ok) return res.text();
    await res.body?.cancel();
    const retryable = res.status === 429 || res.status >= 500;
    const error = new SourceHttpError(
      `HTTP ${res.status} from ${url}`,
      res.status,
      retryable,
    );
    const retryAfter = Number(res.headers.get('retry-after'));
    if (retryable && retryAfter > 0)
      Object.assign(error, { retryAfterMs: Math.min(retryAfter, 600) * 1000 });
    throw error;
  }
}
