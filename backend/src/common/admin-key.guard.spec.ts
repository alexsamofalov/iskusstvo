import type { ExecutionContext } from '@nestjs/common';
import { UnauthorizedException } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { configService } from '../../test/helpers/env.js';
import {
  ADMIN_KEY_HEADER,
  AdminKeyGuard,
  adminAuthMiddleware,
} from './admin-key.guard.js';

const KEY = 'unit-test-admin-key-123';

function httpContext(headers: Record<string, unknown>): ExecutionContext {
  return {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  } as unknown as ExecutionContext;
}

function gqlContext(
  headers: Record<string, unknown> | undefined,
): ExecutionContext {
  const ctx = { getType: () => 'graphql' } as unknown as ExecutionContext;
  vi.spyOn(GqlExecutionContext, 'create').mockReturnValue({
    getContext: () => ({ req: headers ? { headers } : undefined }),
  } as unknown as GqlExecutionContext);
  return ctx;
}

describe('AdminKeyGuard', () => {
  const guard = new AdminKeyGuard(configService({ ADMIN_API_KEY: KEY }));

  afterEach(() => vi.restoreAllMocks());

  it('allows the correct key (HTTP)', () => {
    expect(guard.canActivate(httpContext({ [ADMIN_KEY_HEADER]: KEY }))).toBe(
      true,
    );
  });

  it('allows the correct key (GraphQL)', () => {
    expect(guard.canActivate(gqlContext({ [ADMIN_KEY_HEADER]: KEY }))).toBe(
      true,
    );
  });

  it.each([
    ['missing', {}],
    ['wrong', { [ADMIN_KEY_HEADER]: 'nope' }],
    ['prefix of the key', { [ADMIN_KEY_HEADER]: KEY.slice(0, -1) }],
    ['key plus extra', { [ADMIN_KEY_HEADER]: `${KEY}x` }],
    ['array header', { [ADMIN_KEY_HEADER]: [KEY, KEY] }],
    ['empty', { [ADMIN_KEY_HEADER]: '' }],
  ])('rejects a %s key', (_name, headers) => {
    expect(() => guard.canActivate(httpContext(headers))).toThrow(
      UnauthorizedException,
    );
  });

  it('rejects a GraphQL request without req', () => {
    expect(() => guard.canActivate(gqlContext(undefined))).toThrow(
      UnauthorizedException,
    );
  });
});

describe('adminAuthMiddleware', () => {
  const KEY = 'test-admin-key-0123456789';
  const run = (headers: Record<string, string>) => {
    const res = {
      statusCode: 200,
      headers: {} as Record<string, string>,
      body: '',
      setHeader(n: string, v: string) {
        this.headers[n] = v;
      },
      end(b = '') {
        this.body = b;
      },
    };
    const next = vi.fn();
    adminAuthMiddleware(KEY)({ headers }, res, next);
    return { res, next };
  };
  const basic = (user: string, pass: string) =>
    `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;

  it('accepts the x-admin-key header', () => {
    expect(run({ 'x-admin-key': KEY }).next).toHaveBeenCalled();
  });

  it('accepts HTTP Basic with the key as password, any user name (also with ":" in the key)', () => {
    expect(run({ authorization: basic('admin', KEY) }).next).toHaveBeenCalled();
    expect(run({ authorization: basic('', KEY) }).next).toHaveBeenCalled();
    expect(adminAuthMiddlewareWithColon()).toBe(true);
  });

  it.each([
    ['nothing', {}],
    ['a wrong header', { 'x-admin-key': 'nope' }],
    ['a wrong password', { authorization: basic('admin', 'nope') }],
    ['a non-basic scheme', { authorization: `Bearer ${KEY}` }],
    [
      'basic without colon',
      { authorization: `Basic ${Buffer.from(KEY).toString('base64')}` },
    ],
  ])('rejects %s with a browser login prompt', (_name, headers) => {
    const { res, next } = run(headers as Record<string, string>);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
    expect(res.headers['WWW-Authenticate']).toMatch(/^Basic realm=/);
  });

  function adminAuthMiddlewareWithColon(): boolean {
    const key = 'with:colon:key-0123456789';
    const next = vi.fn();
    const res = { statusCode: 200, setHeader: vi.fn(), end: vi.fn() };
    adminAuthMiddleware(key)(
      { headers: { authorization: basic('u', key) } },
      res,
      next,
    );
    return next.mock.calls.length === 1;
  }
});
