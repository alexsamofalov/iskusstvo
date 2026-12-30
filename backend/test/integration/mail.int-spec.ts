import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { MailModule, Mailer } from '@nestjs/mail';
import { ConfirmEmailMail } from '../../src/accounts/mail/confirm-email.mail.js';
import { parseEnv } from '../../src/config/env.js';
import { mailModuleOptions } from '../../src/mail/mail.config.js';

/** Mailpit's API, beside its SMTP port. */
const MAILPIT = `http://${new URL(process.env.SMTP_URL!).hostname}:8025/api/v1`;

describe('Mail through Mailpit (SMTP)', () => {
  it('delivers a rendered mail with the compose settings', async () => {
    const app = await (
      await Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({
            isGlobal: true,
            ignoreEnvFile: true,
            validate: parseEnv,
          }),
          MailModule.forRootAsync(mailModuleOptions),
        ],
      }).compile()
    ).init();
    const mailer = app.get(Mailer);
    const to = `${randomUUID()}@example.com`;
    await mailer.send(ConfirmEmailMail, {
      to,
      data: {
        name: 'Anna',
        url: 'https://iskusstvo.test/verify-email?token=abc',
      },
    });

    const found = (await (
      await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:${to}`)}`)
    ).json()) as {
      messages: { ID: string; Subject: string; From: { Address: string } }[];
    };
    expect(found.messages).toHaveLength(1);
    expect(found.messages[0]).toMatchObject({
      Subject: 'Confirm your email for pagesiq',
      From: { Address: 'hello@pagesiq.com' },
    });
    const message = (await (
      await fetch(`${MAILPIT}/message/${found.messages[0]!.ID}`)
    ).json()) as {
      HTML: string;
      Text: string;
    };
    expect(message.HTML).toContain(
      'https://iskusstvo.test/verify-email?token=abc',
    );
    expect(message.Text).toContain('Hello Anna');
    await fetch(`${MAILPIT}/messages`, {
      method: 'DELETE',
      body: JSON.stringify({ IDs: [found.messages[0]!.ID] }),
    });
    await app.close();
  });
});
