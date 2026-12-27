import { ConflictException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { OidcService } from '@nestjs/authentication';
import { landing, OidcController } from './oidc.controller.js';

const controller = (
  oidc: Partial<OidcService>,
  env: Record<string, string | undefined> = {},
) =>
  new OidcController(
    oidc as OidcService,
    { get: (key: string) => env[key] } as unknown as ConfigService<never, true>,
  );

describe('landing', () => {
  it('keeps a path on this site only', () => {
    expect(landing('/paintings?page=2')).toBe('/paintings?page=2');
    expect(landing('//evil.example')).toBe('/');
    expect(landing('/\\evil.example')).toBe('/');
    expect(landing('https://evil.example')).toBe('/');
    expect(landing(undefined)).toBe('/');
  });
});

describe('OidcController', () => {
  it('shows the Google button only with both credentials', () => {
    expect(controller({}).providers()).toEqual({ providers: [] });
    expect(controller({}, { GOOGLE_CLIENT_ID: 'id' }).providers()).toEqual({
      providers: [],
    });
    expect(
      controller(
        {},
        { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's' },
      ).providers(),
    ).toEqual({ providers: ['google'] });
  });

  it('starts a login, or a link, with a safe landing page', async () => {
    const start = vi.fn(async () => ({
      url: 'https://accounts.google.com/o?x',
      cookies: [],
    }));
    const c = controller({ start });
    expect(await c.login('google', '//evil.example')).toEqual({
      url: 'https://accounts.google.com/o?x',
    });
    expect(start).toHaveBeenLastCalledWith('google', {
      redirectTo: '/',
      link: false,
    });
    await c.login('google', '/account', 'true');
    expect(start).toHaveBeenLastCalledWith('google', {
      redirectTo: '/account',
      link: true,
    });
  });

  it('lands where the login asked, or explains a refusal', async () => {
    const finish = vi.fn();
    const c = controller({ finish });
    finish.mockResolvedValueOnce({ url: '/paintings', cookies: [] });
    expect(await c.callback('google', { code: 'c', state: 's' })).toEqual({
      url: '/paintings',
    });
    finish.mockRejectedValueOnce(new UnauthorizedException());
    expect(await c.callback('google', {})).toEqual({
      url: '/sign-in?error=google',
    });
    finish.mockRejectedValueOnce(new ConflictException());
    expect(await c.callback('google', {})).toEqual({
      url: '/account?error=google-taken',
    });
  });
});
