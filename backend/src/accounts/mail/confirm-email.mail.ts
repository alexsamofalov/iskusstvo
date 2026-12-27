import { html, type Mailable, type MailContent } from '@nestjs/mail';
import { layout } from '../../mail/layout.js';

export interface ConfirmEmailData {
  name: string;
  url: string;
}

/** Sent after an email sign-up and when the user asks again: proves the address. */
export class ConfirmEmailMail implements Mailable<ConfirmEmailData> {
  render({ name, url }: ConfirmEmailData): MailContent {
    return {
      subject: 'Confirm your email for pagesiq',
      html: layout({
        title: 'Confirm your email',
        body: html`<p>Hello ${name},</p>
          <p>
            Thank you for joining pagesiq. Confirm that this address is yours,
            so you can always get back into your account.
          </p>
          <p>The link works for 24 hours.</p>`,
        action: { label: 'Confirm email', url },
        footer:
          'You get this mail because someone signed up on pagesiq with this address. If it wasn’t you, ignore it.',
      }),
      text: `Hello ${name},\n\nThank you for joining pagesiq. Confirm that this address is yours:\n\n${url}\n\nThe link works for 24 hours. If you didn't sign up, ignore this mail.\n`,
    };
  }
}
