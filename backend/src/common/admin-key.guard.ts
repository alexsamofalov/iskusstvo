import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GqlExecutionContext } from '@nestjs/graphql';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Env } from '../config/env.js';

export const ADMIN_KEY_HEADER = 'x-admin-key';

/**
 * Temporary protection for admin-only operations (until real auth in lesson 3):
 * the request must carry `x-admin-key: <ADMIN_API_KEY>`. Works for HTTP and GraphQL.
 */
@Injectable()
export class AdminKeyGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor(config: ConfigService<Env, true>) {
    this.expected = digest(config.get('ADMIN_API_KEY', { infer: true }));
  }

  canActivate(context: ExecutionContext): boolean {
    const req =
      context.getType<string>() === 'graphql'
        ? GqlExecutionContext.create(context).getContext<{
            req: { headers: Record<string, unknown> };
          }>().req
        : context
            .switchToHttp()
            .getRequest<{ headers: Record<string, unknown> }>();

    if (!matchesAdminKey(req?.headers?.[ADMIN_KEY_HEADER], this.expected)) {
      throw new UnauthorizedException('Missing or invalid admin key');
    }
    return true;
  }
}

export function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Compares fixed-length digests in constant time (no length or timing leak). */
export function matchesAdminKey(
  provided: unknown,
  expectedDigest: Buffer,
): boolean {
  return (
    typeof provided === 'string' &&
    timingSafeEqual(digest(provided), expectedDigest)
  );
}

type Req = { headers: Record<string, string | string[] | undefined> };
type Res = {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
};

/**
 * Express middleware for admin web pages (the queue dashboard): accepts the `x-admin-key`
 * header, or HTTP Basic auth with the admin key as password (any user name) — so a browser
 * shows its own login prompt. Only use it behind HTTPS (Traefik terminates TLS).
 */
export function adminAuthMiddleware(adminKey: string) {
  const expected = digest(adminKey);
  return (req: Req, res: Res, next: () => void): void => {
    const header = req.headers[ADMIN_KEY_HEADER];
    const basic = /^Basic\s+(.+)$/i.exec(
      (req.headers.authorization as string | undefined) ?? '',
    )?.[1];
    const password = basic
      ? Buffer.from(basic, 'base64')
          .toString('utf8')
          .split(':')
          .slice(1)
          .join(':')
      : undefined;
    if (
      matchesAdminKey(header, expected) ||
      matchesAdminKey(password, expected)
    )
      return next();
    res.statusCode = 401;
    res.setHeader(
      'WWW-Authenticate',
      'Basic realm="iskusstvo admin", charset="UTF-8"',
    );
    res.end('Unauthorized');
  };
}
