import { html, type Mailable, type MailContent } from '@nestjs/mail';
import { layout } from '../../mail/layout.js';

export interface ResetPasswordData {
  name: string;
  url: string;
}

/** Sent on "Forgot password?": a one-time link to choose a new password. */
export class ResetPasswordMail implements Mailable<ResetPasswordData> {
  render({ name, url }: ResetPasswordData): MailContent {
    return {
      subject: 'Reset your pagesiq password',
      html: layout({
        title: 'Choose a new password',
        body: html`<p>Hello ${name},</p>
          <p>
            Someone asked to reset the password of your pagesiq account. If it
            was you, choose a new one. The link works once, for an hour, and
            signs you out everywhere else.
          </p>`,
        action: { label: 'Choose a new password', url },
        footer:
          'If you didn’t ask for this, ignore this mail: your password stays as it is.',
      }),
      text: `Hello ${name},\n\nSomeone asked to reset the password of your pagesiq account. If it was you, choose a new one here:\n\n${url}\n\nThe link works once, for an hour. If you didn't ask for this, ignore this mail: your password stays as it is.\n`,
    };
  }
}
