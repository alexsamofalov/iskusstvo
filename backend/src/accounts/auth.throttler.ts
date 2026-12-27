import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { normalizeEmail } from './user.js';

/**
 * Throttles by IP and the address typed: guessing one account's password from many
 * addresses, or many accounts' from one, each runs into a limit.
 */
@Injectable()
export class AuthThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const request = req as unknown as Request;
    const email = (request.body as { email?: unknown } | undefined)?.email;
    return Promise.resolve(
      `${request.ip}:${typeof email === 'string' ? normalizeEmail(email) : ''}`,
    );
  }
}
