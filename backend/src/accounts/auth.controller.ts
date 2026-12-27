import {
  Body,
  ConflictException,
  Controller,
  HttpCode,
  Post,
  Res,
  BadRequestException,
  UnauthorizedException,
  UseGuards,
  UsePipes,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import {
  Authenticate,
  AuthenticationGuard,
  CurrentUser,
  EmailVerificationService,
  PasswordResetService,
  PasswordHasher,
  Public,
  SignInService,
} from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { z } from 'zod';
import { AccountService } from './account.service.js';
import {
  fieldErrors,
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
  tokenSchema,
} from './auth.schemas.js';
import { AuthThrottlerGuard } from './auth.throttler.js';
import { normalizeEmail, type User } from './user.js';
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
    private readonly verification: EmailVerificationService,
    private readonly passwordReset: PasswordResetService,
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
    this.accounts.sendConfirmation(user);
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

  /** The page of the mailed link posts its token here (a GET would be burnt by link scanners). */
  @Public()
  @Throttle(TRIES)
  @HttpCode(200)
  @Post('verify-email')
  async verifyEmail(
    @Body({ schema: tokenSchema }) { token }: z.output<typeof tokenSchema>,
  ) {
    const verified = await this.verification.verify(token);
    if (!verified)
      throw new BadRequestException(
        'This link has expired or was already used. Ask for a new one.',
      );
    return { email: verified.email };
  }

  @Authenticate()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(204)
  @Post('verify-email/resend')
  resendConfirmation(@CurrentUser() user: User): void {
    if (!user.emailVerified) this.accounts.sendConfirmation(user);
  }

  /** Always 204, at once: the answer never tells whether the address has an account. */
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(204)
  @Post('forgot-password')
  forgotPassword(
    @Body({ schema: forgotPasswordSchema })
    body: z.output<typeof forgotPasswordSchema>,
  ): void {
    this.passwordReset.request(normalizeEmail(body.email));
  }

  /** Sets the new password, ends every other sign-in, and signs in on this browser. */
  @Public()
  @Throttle(TRIES)
  @HttpCode(200)
  @Post('reset-password')
  async resetPassword(
    @Body({ schema: resetPasswordSchema })
    body: z.output<typeof resetPasswordSchema>,
  ) {
    const result = await this.passwordReset.reset(body.token, body.password, {
      signIn: true,
    });
    if (!result)
      throw new BadRequestException(
        'This link has expired or was already used. Ask for a new one.',
      );
    const user = await this.users.findById(result.userId);
    return this.accounts.view(user!);
  }
}
