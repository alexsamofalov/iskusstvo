import { ExecutionContext, Injectable } from '@nestjs/common';
import { GqlExecutionContext, type GqlContextType } from '@nestjs/graphql';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';

/**
 * ThrottlerGuard reads the HTTP request/response from the execution context; for GraphQL
 * they live in the GraphQL context instead. Clients are tracked by IP (trust proxy is set,
 * so behind Traefik that's the real client, not the proxy).
 */
@Injectable()
export class GqlThrottlerGuard extends ThrottlerGuard {
  protected override getRequestResponse(context: ExecutionContext) {
    if (context.getType<GqlContextType>() === 'graphql') {
      const { req } = GqlExecutionContext.create(context).getContext<{
        req: Request;
      }>();
      return { req, res: req.res as Response } as unknown as ReturnType<
        ThrottlerGuard['getRequestResponse']
      >;
    }
    return super.getRequestResponse(context);
  }
}
