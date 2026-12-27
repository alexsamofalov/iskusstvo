import type { INestApplicationContext } from '@nestjs/common';
import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  PasswordHasher,
  SessionService,
  type OidcProfile,
} from '@nestjs/authentication';
import {
  GoogleAccounts,
  nameFrom,
} from '../../src/accounts/google-accounts.js';
import { UsersRepository } from '../../src/accounts/users.repository.js';
import { CoreModule } from '../../src/core.module.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { resetState } from '../helpers/services.js';

const profile = (over: Partial<OidcProfile> = {}): OidcProfile => ({
  provider: 'google',
  subject: '1234567890',
  email: 'Anna@Example.com',
  emailVerified: true,
  name: 'Anna Pavlova',
  claims: {},
  ...over,
});

describe('GoogleAccounts (Postgres)', () => {
  let app: INestApplicationContext;
  let users: UsersRepository;
  let google: GoogleAccounts;
  const revokeAll = vi.fn(async () => undefined);
  const hasher = new PasswordHasher();

  beforeAll(async () => {
    app = await (
      await Test.createTestingModule({
        imports: [CoreModule, ImagesModule],
        providers: [UsersRepository],
      }).compile()
    ).init();
    users = app.get(UsersRepository);
    const registry = { registerHandler: vi.fn() };
    google = new GoogleAccounts(
      users,
      hasher,
      { revokeAll } as unknown as SessionService,
      registry as never,
    );
    expect(registry.registerHandler).toHaveBeenCalledWith('oidc', google);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await resetState(app);
    revokeAll.mockClear();
  });

  const resolve = (p: OidcProfile, linkTo?: { id: string }) =>
    google.resolveUser(p, {} as never, linkTo ? { linkTo } : {});

  it('stores the longest name Google can give', async () => {
    const { id } = (await resolve(profile({ name: '👩‍🎨'.repeat(30) })))!;
    expect((await users.findById(id))?.name).toBe('👩‍🎨'.repeat(26));
  });

  it('creates a confirmed account with Google’s name and a password nobody knows', async () => {
    const { id } = (await resolve(profile()))!;
    const user = await users.findById(id);
    expect(user).toMatchObject({
      email: 'anna@example.com',
      name: 'Anna Pavlova',
      emailVerified: true,
      hasPassword: false,
    });
    expect(await users.passwordHashOf(id)).toMatch(/^\$scrypt/);
    expect(await users.providersOf(id)).toEqual(['google']);
    // The next sign-in finds the same account by the Google identity.
    expect((await resolve(profile({ email: 'changed@example.com' })))!.id).toBe(
      id,
    );
  });

  it('links Google to a confirmed account with the same address, keeping its password', async () => {
    const owner = await users.create({
      email: 'anna@example.com',
      name: 'Anna',
      passwordHash: await hasher.hash('password1'),
      verified: true,
    });
    expect((await resolve(profile()))!.id).toBe(owner.id);
    expect(await users.findById(owner.id)).toMatchObject({
      name: 'Anna',
      hasPassword: true,
    });
    expect(await users.providersOf(owner.id)).toEqual(['google']);
    expect(revokeAll).not.toHaveBeenCalled();
  });

  it('claims an unconfirmed account: confirms it, drops its password, ends its sessions', async () => {
    const squatter = await users.create({
      email: 'anna@example.com',
      name: 'Someone',
      passwordHash: await hasher.hash('password1'),
    });
    expect((await resolve(profile()))!.id).toBe(squatter.id);
    expect(await users.findById(squatter.id)).toMatchObject({
      emailVerified: true,
      hasPassword: false,
    });
    expect(await users.passwordHashOf(squatter.id)).toBeNull();
    expect(revokeAll).toHaveBeenCalledWith(squatter.id);
  });

  it('signs nobody in with an address Google doesn’t vouch for', async () => {
    expect(await resolve(profile({ emailVerified: false }))).toBeNull();
    expect(await resolve(profile({ email: undefined }))).toBeNull();
    expect(await users.findByEmail('anna@example.com')).toBeNull();
  });

  it('connects Google to the signed-in user, once', async () => {
    const me = await users.create({
      email: 'me@example.com',
      name: 'Me',
      passwordHash: null,
      verified: true,
    });
    const other = await users.create({
      email: 'o@example.com',
      name: 'O',
      passwordHash: null,
      verified: true,
    });
    // Connecting doesn't need the addresses to match.
    expect(await resolve(profile({ emailVerified: false }), me)).toEqual(me);
    expect(await users.providersOf(me.id)).toEqual(['google']);
    expect((await resolve(profile(), me))!.id).toBe(me.id);
    await expect(resolve(profile(), other)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});

describe('nameFrom', () => {
  it('takes Google’s name, else the address, at most 80 code points', () => {
    expect(nameFrom({ name: '  Anna ', email: 'a@x.com' })).toBe('Anna');
    expect(nameFrom({ name: '', email: 'anna.p@x.com' })).toBe('anna.p');
    expect(nameFrom({})).toBe('Reader');
    expect(nameFrom({ name: 'é'.repeat(100) })).toHaveLength(80);
    // Three code points each: 26 fit in 80, and the 27th is not cut in two.
    expect(nameFrom({ name: '👩‍🎨'.repeat(30) })).toBe('👩‍🎨'.repeat(26));
  });
});
