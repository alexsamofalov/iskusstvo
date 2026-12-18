import type { ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { GqlThrottlerGuard } from './gql-throttler.guard.js';

type Exposed = {
  getRequestResponse(ctx: ExecutionContext): { req: unknown; res: unknown };
};

describe('GqlThrottlerGuard', () => {
  const guard = Object.create(GqlThrottlerGuard.prototype) as Exposed;

  it('takes req/res from the GraphQL context', () => {
    const res = { header: vi.fn() };
    const req = { ip: '203.0.113.7', res };
    const ctx = { getType: () => 'graphql' } as unknown as ExecutionContext;
    vi.spyOn(GqlExecutionContext, 'create').mockReturnValue({
      getContext: () => ({ req }),
    } as unknown as GqlExecutionContext);

    expect(guard.getRequestResponse(ctx)).toEqual({ req, res });
  });

  it('falls back to plain HTTP for REST routes', () => {
    const req = { ip: '203.0.113.7' };
    const res = {};
    const ctx = {
      getType: () => 'http',
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    } as unknown as ExecutionContext;
    expect(guard.getRequestResponse(ctx)).toEqual({ req, res });
  });
});
