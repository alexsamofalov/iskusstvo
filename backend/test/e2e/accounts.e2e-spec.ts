import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { AppModule } from '../../src/app.module.js';
import { ConfirmEmailMail } from '../../src/accounts/mail/confirm-email.mail.js';
import { ResetPasswordMail } from '../../src/accounts/mail/reset-password.mail.js';
import sharp from 'sharp';
import { eq } from 'drizzle-orm';
import {
  getDb,
  resetState,
  toInternalS3Url,
  waitFor,
} from '../helpers/services.js';
import { users } from '../../src/db/schema/index.js';

const ME = /* GraphQL */ `
  query {
    me {
      id
      name
      email
      emailVerified
      country
      avatar
      hasPassword
      providers
    }
  }
`;

/** The `name=value` of each Set-Cookie, for the next request's Cookie header. */
function cookiesOf(res: request.Response): string {
  const set = res.headers['set-cookie'] as unknown as string[] | undefined;
  return (set ?? []).map((c) => c.split(';')[0]).join('; ');
}

describe('Accounts (HTTP, real services)', () => {
  let app: INestApplication<App>;
  const mailbox = new InMemoryMailTransport();
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = (
      await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(MailTransport)
        .useValue(mailbox)
        .compile()
    ).createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await resetState(app);
    mailbox.clear();
  });

  const me = (cookie = '') =>
    http()
      .post('/graphql')
      .set('Cookie', cookie)
      .send({ query: ME })
      .then(
        (r) =>
          (r.body as { data: { me: Record<string, unknown> | null } }).data.me,
      );

  const signUp = (body: Record<string, unknown>) =>
    http().post('/auth/sign-up').send(body);

  it('signs up, is signed in, signs out', async () => {
    const res = await signUp({
      name: '  Anna Pavlova ',
      email: ' Anna@Example.COM',
      country: 'GB',
      password: 'correct horse',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: 'Anna Pavlova',
      email: 'anna@example.com',
      emailVerified: false,
      country: 'GB',
      hasPassword: true,
      providers: [],
    });
    const setCookie = (res.headers['set-cookie'] as unknown as string[])[0]!;
    expect(setCookie).toMatch(/^__Host-sid=.+; .*HttpOnly/i);
    expect(setCookie).toMatch(/Secure/);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    const cookie = cookiesOf(res);

    expect(await me(cookie)).toMatchObject({
      email: 'anna@example.com',
      name: 'Anna Pavlova',
    });
    expect(await me()).toBeNull();
    const [row] = await getDb(app).select().from(users);
    expect(row!.passwordHash).toMatch(/^\$scrypt/);

    await http().post('/auth/sign-out').set('Cookie', cookie).expect(204);
    expect(await me(cookie)).toBeNull();
  });

  it('refuses a taken address and a bad form, field by field', async () => {
    await signUp({
      name: 'A',
      email: 'a@example.com',
      password: 'password1',
    }).expect(201);
    const taken = await signUp({
      name: 'B',
      email: 'A@example.com',
      password: 'password2',
    });
    expect(taken.status).toBe(409);
    expect(taken.body.fields.email).toMatch(/already exists/);

    const bad = await signUp({
      name: '',
      email: 'nope',
      password: 'short',
      country: 'gb',
    });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.fields).sort()).toEqual([
      'country',
      'email',
      'name',
      'password',
    ]);
  });

  it('signs in with the right password only, and remembers only when asked', async () => {
    await signUp({
      name: 'A',
      email: 'a@example.com',
      password: 'password1',
    }).expect(201);
    const wrong = await http()
      .post('/auth/sign-in')
      .send({ email: 'a@example.com', password: 'password2' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.message).toBe('Wrong email or password');
    const nobody = await http()
      .post('/auth/sign-in')
      .send({ email: 'b@example.com', password: 'password1' });
    expect(nobody.status).toBe(401);
    expect(nobody.body.message).toBe('Wrong email or password');

    const kept = await http()
      .post('/auth/sign-in')
      .send({ email: 'A@example.com', password: 'password1' })
      .expect(200);
    expect((kept.headers['set-cookie'] as unknown as string[])[0]).toMatch(
      /Max-Age=/,
    );
    expect(await me(cookiesOf(kept))).toMatchObject({ email: 'a@example.com' });

    const brief = await http()
      .post('/auth/sign-in')
      .send({ email: 'a@example.com', password: 'password1', remember: false })
      .expect(200);
    expect((brief.headers['set-cookie'] as unknown as string[])[0]).not.toMatch(
      /Max-Age=|Expires=/i,
    );
    expect(await me(cookiesOf(brief))).toMatchObject({
      email: 'a@example.com',
    });
  });

  it('slows down guessing: ten tries a minute per address', async () => {
    const tries = [];
    for (let i = 0; i < 11; i++)
      tries.push(
        await http()
          .post('/auth/sign-in')
          .send({ email: 'x@example.com', password: `guess${i}` }),
      );
    expect(tries.slice(0, 10).every((r) => r.status === 401)).toBe(true);
    expect(tries[10]!.status).toBe(429);
  });

  it('refuses a sign-in posted from another site', async () => {
    await signUp({
      name: 'A',
      email: 'a@example.com',
      password: 'password1',
    }).expect(201);
    await http()
      .post('/auth/sign-in')
      .set('Origin', 'https://evil.example')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ email: 'a@example.com', password: 'password1' })
      .expect(403);
  });

  it('mails a link that confirms the address once', async () => {
    const res = await signUp({
      name: 'Anna',
      email: 'anna@example.com',
      password: 'password1',
    }).expect(201);
    const cookie = cookiesOf(res);
    await waitFor(() => Promise.resolve(mailbox.mails.length === 1), {
      what: 'the confirmation mail',
    });
    const mail = mailbox.assertSent({
      to: 'anna@example.com',
      mail: ConfirmEmailMail,
    });
    expect(mail.subject).toBe('Confirm your email for pagesiq');
    expect(mail.html).toContain('Hello Anna');
    const link = mail.link('/verify-email');
    expect(link.origin).toBe(process.env.WEB_ORIGIN);
    const token = link.searchParams.get('token')!;

    const ok = await http()
      .post('/auth/verify-email')
      .send({ token })
      .expect(200);
    expect(ok.body).toEqual({ email: 'anna@example.com' });
    expect(await me(cookie)).toMatchObject({ emailVerified: true });
    const again = await http().post('/auth/verify-email').send({ token });
    expect(again.status).toBe(400);
    expect(again.body.message).toMatch(/expired or was already used/);
    await http().post('/auth/verify-email').send({ token: 'x' }).expect(400);

    // Verified: asking again sends nothing.
    await http()
      .post('/auth/verify-email/resend')
      .set('Cookie', cookie)
      .expect(204);
    expect(mailbox.mails).toHaveLength(1);
  });

  it('mails a new link on request, to the signed-in only', async () => {
    const res = await signUp({
      name: 'A',
      email: 'a@example.com',
      password: 'password1',
    }).expect(201);
    await waitFor(() => Promise.resolve(mailbox.mails.length === 1), {
      what: 'the first mail',
    });
    await http().post('/auth/verify-email/resend').expect(401);
    await http()
      .post('/auth/verify-email/resend')
      .set('Cookie', cookiesOf(res))
      .expect(204);
    await waitFor(() => Promise.resolve(mailbox.mails.length === 2), {
      what: 'the second mail',
    });
  });

  it('still signs up when the mail fails', async () => {
    mailbox.failNext(
      Object.assign(new Error('mail server down'), { permanent: true }),
    );
    const res = await signUp({
      name: 'A',
      email: 'a@example.com',
      password: 'password1',
    });
    expect(res.status).toBe(201);
  });

  it('resets a forgotten password once, signs in, and ends the other sessions', async () => {
    const res = await signUp({
      name: 'Anna',
      email: 'anna@example.com',
      password: 'password1',
    }).expect(201);
    const old = cookiesOf(res);
    await waitFor(() => Promise.resolve(mailbox.mails.length === 1), {
      what: 'the confirmation mail',
    });

    await http()
      .post('/auth/forgot-password')
      .send({ email: ' ANNA@example.com' })
      .expect(204);
    await http()
      .post('/auth/forgot-password')
      .send({ email: 'nobody@example.com' })
      .expect(204);
    await waitFor(
      () =>
        Promise.resolve(
          mailbox.filter({ mail: ResetPasswordMail }).length === 1,
        ),
      {
        what: 'the reset mail',
      },
    );
    const mail = mailbox.assertSent({
      to: 'anna@example.com',
      mail: ResetPasswordMail,
    });
    expect(mailbox.filter({ to: 'nobody@example.com' })).toHaveLength(0);
    const link = mail.link('/reset-password');
    expect(link.origin).toBe(process.env.WEB_ORIGIN);
    const token = link.searchParams.get('token')!;

    const short = await http()
      .post('/auth/reset-password')
      .send({ token, password: 'short' });
    expect(short.status).toBe(400);
    expect(short.body.fields.password).toMatch(/at least 8/);

    const done = await http()
      .post('/auth/reset-password')
      .send({ token, password: 'new password' })
      .expect(200);
    // The link went to the address: that proves it.
    expect(done.body).toMatchObject({
      email: 'anna@example.com',
      emailVerified: true,
    });
    expect(await me(cookiesOf(done))).toMatchObject({
      email: 'anna@example.com',
    });
    expect(await me(old)).toBeNull();

    const again = await http()
      .post('/auth/reset-password')
      .send({ token, password: 'other password' });
    expect(again.status).toBe(400);
    expect(again.body.message).toMatch(/expired or was already used/);
    await http()
      .post('/auth/sign-in')
      .send({ email: 'anna@example.com', password: 'password1' })
      .expect(401);
    await http()
      .post('/auth/sign-in')
      .send({ email: 'anna@example.com', password: 'new password' })
      .expect(200);
  });

  it('has no Google sign-in without credentials', async () => {
    expect((await http().get('/auth/providers').expect(200)).body).toEqual({
      providers: [],
    });
    await http().get('/auth/oidc/google/login').expect(404);
  });

  describe('the account page', () => {
    let cookie: string;
    beforeEach(async () => {
      cookie = cookiesOf(
        await signUp({
          name: 'Anna',
          email: 'anna@example.com',
          password: 'password1',
        }).expect(201),
      );
    });

    it('is for the signed-in only', async () => {
      await http().patch('/account/profile').send({ name: 'X' }).expect(401);
      await http()
        .post('/account/password')
        .send({ password: 'password2' })
        .expect(401);
      await http().post('/account/avatar').expect(401);
    });

    it('updates the name and the country', async () => {
      const res = await http()
        .patch('/account/profile')
        .set('Cookie', cookie)
        .send({ name: ' Anna Pavlova ', country: 'FR' })
        .expect(200);
      expect(res.body).toMatchObject({ name: 'Anna Pavlova', country: 'FR' });
      expect(await me(cookie)).toMatchObject({
        name: 'Anna Pavlova',
        country: 'FR',
      });
      await http()
        .patch('/account/profile')
        .set('Cookie', cookie)
        .send({ name: 'Anna', country: null })
        .expect(200);
      const bad = await http()
        .patch('/account/profile')
        .set('Cookie', cookie)
        .send({ name: '' });
      expect(bad.status).toBe(400);
      expect(bad.body.fields.name).toBe('Enter your name');
    });

    it('changes the password with the current one, ending the other sessions', async () => {
      const other = cookiesOf(
        await http()
          .post('/auth/sign-in')
          .send({ email: 'anna@example.com', password: 'password1' })
          .expect(200),
      );
      const wrong = await http()
        .post('/account/password')
        .set('Cookie', cookie)
        .send({ current: 'nope', password: 'password2' });
      expect(wrong.status).toBe(400);
      expect(wrong.body.fields.current).toMatch(/current password/);
      await http()
        .post('/account/password')
        .set('Cookie', cookie)
        .send({ password: 'password2' })
        .expect(400);

      await http()
        .post('/account/password')
        .set('Cookie', cookie)
        .send({ current: 'password1', password: 'password2' })
        .expect(204);
      expect(await me(cookie)).toMatchObject({ email: 'anna@example.com' });
      expect(await me(other)).toBeNull();
      await http()
        .post('/auth/sign-in')
        .send({ email: 'anna@example.com', password: 'password2' })
        .expect(200);
    });

    it('sets a first password without asking for one nobody knows', async () => {
      await getDb(app)
        .update(users)
        .set({ passwordGenerated: true })
        .where(eq(users.email, 'anna@example.com'));
      expect(await me(cookie)).toMatchObject({ hasPassword: false });
      await http()
        .post('/account/password')
        .set('Cookie', cookie)
        .send({ password: 'chosen password' })
        .expect(204);
      expect(await me(cookie)).toMatchObject({ hasPassword: true });
    });

    it('stores an avatar as a 512 px square AVIF, replacing the last one', async () => {
      const photo = await sharp({
        create: { width: 1200, height: 800, channels: 3, background: '#c33' },
      })
        .jpeg()
        .toBuffer();
      const first = await http()
        .post('/account/avatar')
        .set('Cookie', cookie)
        .attach('avatar', photo, {
          filename: 'me.jpg',
          contentType: 'image/jpeg',
        })
        .expect(201);
      expect(first.body.avatar).toMatch(
        /\/avatars\/[0-9a-f-]+\/[0-9a-f]{16}\.avif$/,
      );
      const stored = await fetch(toInternalS3Url(first.body.avatar));
      expect(stored.headers.get('content-type')).toBe('image/avif');
      const meta = await sharp(
        Buffer.from(await stored.arrayBuffer()),
      ).metadata();
      expect(meta).toMatchObject({ width: 512, height: 512 });
      expect((await me(cookie))?.avatar).toBe(first.body.avatar);

      const second = await http()
        .post('/account/avatar')
        .set('Cookie', cookie)
        .attach(
          'avatar',
          await sharp({
            create: {
              width: 300,
              height: 300,
              channels: 3,
              background: '#36c',
            },
          })
            .png()
            .toBuffer(),
          'me.png',
        )
        .expect(201);
      expect(second.body.avatar).not.toBe(first.body.avatar);
      expect((await fetch(toInternalS3Url(first.body.avatar))).status).toBe(
        404,
      );

      await http().delete('/account/avatar').set('Cookie', cookie).expect(200);
      expect((await me(cookie))?.avatar).toBeNull();
      expect((await fetch(toInternalS3Url(second.body.avatar))).status).toBe(
        404,
      );
    });

    it('refuses what isn’t a picture, or nothing at all', async () => {
      const text = await http()
        .post('/account/avatar')
        .set('Cookie', cookie)
        .attach('avatar', Buffer.from('hello'), {
          filename: 'me.jpg',
          contentType: 'image/jpeg',
        });
      expect(text.status).toBe(400);
      expect(text.body.message).toMatch(/isn’t a picture/);
      const svg = await http()
        .post('/account/avatar')
        .set('Cookie', cookie)
        .attach(
          'avatar',
          Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
          ),
          'me.svg',
        );
      expect(svg.status).toBe(400);
      expect(svg.body.message).toMatch(/JPEG, PNG, WebP or AVIF/);
      await http().post('/account/avatar').set('Cookie', cookie).expect(400);
      const huge = await http()
        .post('/account/avatar')
        .set('Cookie', cookie)
        .attach('avatar', Buffer.alloc(5 * 1024 * 1024 + 1), 'big.jpg');
      expect(huge.status).toBe(413);
    });
  });
});
