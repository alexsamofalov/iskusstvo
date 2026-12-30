import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticationModule, google } from '@nestjs/authentication';
import type { Env } from '../config/env.js';
import { AccountResolver } from './account.resolver.js';
import { AccountService } from './account.service.js';
import { AccountController } from './account.controller.js';
import { AuthController } from './auth.controller.js';
import { DrizzleAuthenticationStore } from './auth.store.js';
import { EmailVerification } from './email-verification.js';
import { PasswordReset } from './password-reset.js';
import { GoogleAccounts } from './google-accounts.js';
import { OidcController } from './oidc.controller.js';
import { AuthThrottlerGuard } from './auth.throttler.js';
import { SessionAuth } from './session.auth.js';
import { UsersRepository } from './users.repository.js';

/**
 * Accounts: sign-up and sign-in by email and password, sessions in a cookie, a mailed link
 * that confirms the address, one that resets a forgotten password, and
 * Google sign-in. The guard runs
 * only where a route asks for it (`@UseGuards(AuthenticationGuard)`): the catalog stays public.
 */
@Module({
  imports: [
    AuthenticationModule.forRootAsync({
      globalGuard: false,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        oidc: {
          // Through the site's origin (Next rewrites /auth): the session cookie is set there.
          callbackUrl: `${config.get('WEB_ORIGIN', { infer: true })}/auth/oidc/:provider/callback`,
          providers: (name: string) => {
            const clientId = config.get('GOOGLE_CLIENT_ID', { infer: true });
            const clientSecret = config.get('GOOGLE_CLIENT_SECRET', {
              infer: true,
            });
            return name === 'google' && clientId && clientSecret
              ? google({ clientId, clientSecret })
              : undefined;
          },
        },
        passwordReset: {
          url: `${config.get('WEB_ORIGIN', { infer: true })}/reset-password`,
          ttl: '1h',
        },
        emailVerification: {
          url: `${config.get('WEB_ORIGIN', { infer: true })}/verify-email`,
          ttl: '24h',
        },
        session: {
          absoluteTtl: '30d',
          idleTtl: '14d',
          // The site posts through its own origin (Next rewrites /auth to the API).
          trustedOrigins: [config.get('WEB_ORIGIN', { infer: true })],
          metadata: (request) => ({
            userAgent: request.headers['user-agent'] ?? null,
          }),
        },
      }),
    }),
  ],
  controllers: [AuthController, OidcController, AccountController],
  providers: [
    UsersRepository,
    DrizzleAuthenticationStore,
    SessionAuth,
    EmailVerification,
    PasswordReset,
    GoogleAccounts,
    AccountService,
    AccountResolver,
    AuthThrottlerGuard,
  ],
  exports: [UsersRepository, AccountService],
})
export class AccountsModule {}
