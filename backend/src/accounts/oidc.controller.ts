import {
  ConflictException,
  Controller,
  Get,
  Param,
  Query,
  Redirect,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Authenticate,
  AuthenticationGuard,
  OidcService,
  Public,
} from '@nestjs/authentication';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Env } from '../config/env.js';

/** A relative path on this site, else the home page: never another site. */
export function landing(next: unknown): string {
  return typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : '/';
}

/** Sign-in with Google (or another provider later): the redirect there and the way back. */
@Controller('auth')
@UseGuards(AuthenticationGuard, ThrottlerGuard)
export class OidcController {
  constructor(
    private readonly oidc: OidcService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Which buttons the sign-in page shows. */
  @Public()
  @Get('providers')
  providers(): { providers: string[] } {
    const google =
      this.config.get('GOOGLE_CLIENT_ID', { infer: true }) &&
      this.config.get('GOOGLE_CLIENT_SECRET', { infer: true });
    return { providers: google ? ['google'] : [] };
  }

  /** `?next=/path` lands there afterwards; `?link=true` connects Google to the signed-in user. */
  @Authenticate({ optional: true })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('oidc/:provider/login')
  @Redirect()
  async login(
    @Param('provider') provider: string,
    @Query('next') next?: string,
    @Query('link') link?: string,
  ) {
    const { url } = await this.oidc.start(provider, {
      redirectTo: landing(next),
      link: link === 'true',
    });
    return { url };
  }

  /** Back from the provider. A refusal lands on the sign-in page with the reason in `error`. */
  @Public()
  @Get('oidc/:provider/callback')
  @Redirect()
  async callback(
    @Param('provider') provider: string,
    @Query() query: Record<string, unknown>,
  ) {
    try {
      const { url } = await this.oidc.finish(provider, query);
      return { url };
    } catch (error) {
      if (error instanceof ConflictException)
        return { url: '/account?error=google-taken' };
      return { url: `/sign-in?error=${encodeURIComponent(provider)}` };
    }
  }
}
