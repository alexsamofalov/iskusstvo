import type { ConfigService } from '@nestjs/config';
import { LogMailTransport, ResendTransport, SmtpTransport } from '@nestjs/mail';
import type { Env } from '../config/env.js';
import { createMailOptions } from './mail.config.js';
import { layout } from './layout.js';
import { html } from '@nestjs/mail';

const config = (env: Partial<Env>) =>
  ({
    get: (key: keyof Env) =>
      ({
        MAIL_FROM: 'pagesiq <hello@pagesiq.com>',
        SMTP_URL: 'smtp://mailpit:1025',
        ...env,
      })[key],
  }) as unknown as ConfigService<Env, true>;

describe('createMailOptions', () => {
  it('picks the transport MAIL_TRANSPORT names', () => {
    expect(
      createMailOptions(config({ MAIL_TRANSPORT: 'smtp' })).transport,
    ).toBeInstanceOf(SmtpTransport);
    expect(
      createMailOptions(
        config({ MAIL_TRANSPORT: 'resend', RESEND_API_KEY: 're_x' }),
      ).transport,
    ).toBeInstanceOf(ResendTransport);
    const log = createMailOptions(config({ MAIL_TRANSPORT: 'log' }));
    expect(log).toMatchObject({ from: 'pagesiq <hello@pagesiq.com>' });
    expect(log.transport).toBeInstanceOf(LogMailTransport);
  });
});

describe('layout', () => {
  it('escapes, and leaves the button out when there is none', () => {
    const page = layout({
      title: 'Hi <you>',
      body: html`<p>${'<b>'}</p>`,
    }).value;
    expect(page).toContain('Hi &lt;you&gt;');
    expect(page).toContain('<p>&lt;b&gt;</p>');
    expect(page).not.toContain('Or open this link');
    expect(page).toContain('pagesiq · art, music and literature');
    const withButton = layout({
      title: 'T',
      body: html``,
      action: { label: 'Go', url: 'https://example.com/?a=1&b=2' },
      footer: 'F',
    }).value;
    expect(withButton).toContain('href="https://example.com/?a=1&amp;b=2"');
    expect(withButton).toMatch(/>\s*F\s*</);
  });
});
