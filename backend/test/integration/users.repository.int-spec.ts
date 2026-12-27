import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  EmailTakenError,
  UsersRepository,
} from '../../src/accounts/users.repository.js';
import { CoreModule } from '../../src/core.module.js';
import { resetState } from '../helpers/services.js';
import { ImagesModule } from '../../src/images/images.module.js';

describe('UsersRepository (Postgres)', () => {
  let app: INestApplicationContext;
  let repo: UsersRepository;

  beforeAll(async () => {
    app = await (
      await Test.createTestingModule({
        imports: [CoreModule, ImagesModule],
        providers: [UsersRepository],
      }).compile()
    ).init();
    repo = app.get(UsersRepository);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await resetState(app);
  });

  it('creates, finds and refuses a second account for an address', async () => {
    const user = await repo.create({
      email: 'a@example.com',
      name: 'A',
      passwordHash: 'h',
    });
    expect(user).toMatchObject({
      emailVerified: false,
      hasPassword: true,
      country: null,
      avatar: null,
    });
    expect(await repo.findById(user.id)).toEqual(user);
    expect(await repo.findByEmail('a@example.com')).toEqual(user);
    expect(await repo.findByEmail('b@example.com')).toBeNull();
    expect(
      await repo.findById('01a29d7e-0000-7000-8000-000000000000'),
    ).toBeNull();
    expect(await repo.findCredentials('a@example.com')).toEqual({
      user,
      passwordHash: 'h',
    });
    expect(await repo.findCredentials('b@example.com')).toBeNull();
    await expect(
      repo.create({ email: 'a@example.com', name: 'B', passwordHash: null }),
    ).rejects.toBeInstanceOf(EmailTakenError);
    // Anything else still throws as it is.
    await expect(
      repo.create({ email: 'NOT LOWER', name: 'C', passwordHash: null }),
    ).rejects.not.toBeInstanceOf(EmailTakenError);
  });

  it('updates the profile, the password and the avatar', async () => {
    const { id } = await repo.create({
      email: 'a@example.com',
      name: 'A',
      passwordHash: 'h',
      verified: true,
    });
    expect(
      await repo.updateProfile(id, { name: 'Anna', country: 'FR' }),
    ).toMatchObject({
      name: 'Anna',
      country: 'FR',
      emailVerified: true,
    });
    expect(
      await repo.updateProfile('01a29d7e-0000-7000-8000-000000000000', {
        name: 'X',
        country: null,
      }),
    ).toBeNull();
    await repo.setPasswordHash(id, null);
    expect(await repo.passwordHashOf(id)).toBeNull();
    expect((await repo.findById(id))?.hasPassword).toBe(false);
    await repo.setAvatar(id, 'avatars/x/a.avif');
    expect((await repo.findById(id))?.avatar).toBe('avatars/x/a.avif');
  });

  it('marks an address verified only while it is still the account’s', async () => {
    const { id } = await repo.create({
      email: 'a@example.com',
      name: 'A',
      passwordHash: null,
    });
    expect(await repo.markVerified(id, 'old@example.com')).toBe(false);
    expect(await repo.markVerified(id, 'a@example.com')).toBe(true);
    expect(await repo.markVerified(id, 'a@example.com')).toBe(true);
    expect((await repo.findById(id))?.emailVerified).toBe(true);
  });

  it('links identities by provider and subject', async () => {
    const user = await repo.create({
      email: 'a@example.com',
      name: 'A',
      passwordHash: null,
    });
    expect(await repo.findByIdentity('google', '123')).toBeNull();
    await repo.transaction((tx) =>
      repo.linkIdentity(
        {
          provider: 'google',
          subject: '123',
          userId: user.id,
          email: 'a@example.com',
        },
        tx,
      ),
    );
    await repo.linkIdentity({
      provider: 'google',
      subject: '123',
      userId: user.id,
      email: null,
    });
    expect(await repo.findByIdentity('google', '123')).toEqual(user);
    expect(await repo.providersOf(user.id)).toEqual(['google']);
  });
});
