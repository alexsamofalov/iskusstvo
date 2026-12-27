import {
  Body,
  ConflictException,
  Controller,
  HttpCode,
  Post,
  Res,
  UnauthorizedException,
  UseGuards,
  UsePipes,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import {
  Authenticate,
  AuthenticationGuard,
  PasswordHasher,
  Public,
  SignInService,
} from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { z } from 'zod';
import { AccountService } from './account.service.js';
import { fieldErrors, signInSchema, signUpSchema } from './auth.schemas.js';
import { AuthThrottlerGuard } from './auth.throttler.js';
import { normalizeEmail } from './user.js';
import { EmailTakenError, UsersRepository } from './users.repository.js';

/** At most this many tries a minute per IP and address. */
const TRIES = { default: { limit: 10, ttl: 60_000 } };

/**
 * Drops `Max-Age` and `Expires` from the session cookie just set: the browser then forgets
 * it when it closes ("Keep me signed in" unticked). The session itself still expires on time.
 */
export function forgetOnClose(res: Response): void {
  const header = res.getHeader('Set-Cookie');
  if (!header) return;
  const cookies = (Array.isArray(header) ? header : [String(header)]).map(
    (cookie) =>
      cookie.startsWith('__Host-sid=') || cookie.startsWith('sid=')
        ? cookie.replace(/;\s*(Max-Age|Expires)=[^;]*/gi, '')
        : cookie,
  );
  res.setHeader('Set-Cookie', cookies);
}

@Controller('auth')
@UseGuards(AuthenticationGuard, AuthThrottlerGuard)
@UsePipes(new StandardSchemaValidationPipe({ exceptionFactory: fieldErrors }))
export class AuthController {
  constructor(
    private readonly users: UsersRepository,
    private readonly hasher: PasswordHasher,
    private readonly signInService: SignInService,
    private readonly accounts: AccountService,
  ) {}

  @Public()
  @Throttle(TRIES)
  @Post('sign-up')
  async signUp(
    @Body({ schema: signUpSchema }) body: z.output<typeof signUpSchema>,
  ) {
    let user;
    try {
      user = await this.users.create({
        email: normalizeEmail(body.email),
        name: body.name,
        country: body.country,
        passwordHash: await this.hasher.hash(body.password),
      });
    } catch (error) {
      if (error instanceof EmailTakenError)
        throw new ConflictException({
          message: error.message,
          fields: {
            email:
              'An account with this email already exists. Sign in instead?',
          },
        });
      throw error;
    }
    await this.signInService.signIn(user.id, { method: 'password' });
    await this.accounts.welcome(user);
    return this.accounts.view(user);
  }

  @Public()
  @Throttle(TRIES)
  @HttpCode(200)
  @Post('sign-in')
  async signIn(
    @Body({ schema: signInSchema }) body: z.output<typeof signInSchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const found = await this.users.findCredentials(normalizeEmail(body.email));
    // Checks a dummy hash when there's no account: the time taken doesn't tell.
    const valid = await this.hasher.verify(
      body.password,
      found?.passwordHash ?? undefined,
    );
    if (!valid || !found)
      throw new UnauthorizedException('Wrong email or password');
    if (found.passwordHash && this.hasher.needsRehash(found.passwordHash))
      await this.users.setPasswordHash(
        found.user.id,
        await this.hasher.hash(body.password),
      );
    await this.signInService.signIn(found.user.id, { method: 'password' });
    if (!body.remember) forgetOnClose(res);
    return this.accounts.view(found.user);
  }

  @Authenticate({ optional: true })
  @HttpCode(204)
  @Post('sign-out')
  async signOut(): Promise<void> {
    await this.signInService.signOut();
  }
}
