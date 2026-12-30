import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  EmailVerificationHandler,
  type EmailVerificationLink,
} from '@nestjs/authentication';
import { Mailer } from '@nestjs/mail';
import { ConfirmEmailMail } from './mail/confirm-email.mail.js';
import { UsersRepository } from './users.repository.js';

/** Mails the confirmation link, and records the address as proved when it comes back. */
@Injectable()
export class EmailVerification extends EmailVerificationHandler {
  constructor(
    private readonly users: UsersRepository,
    private readonly mailer: Mailer,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerHandler('emailVerification', this);
  }

  async send(link: EmailVerificationLink): Promise<void> {
    const user = await this.users.findById(link.userId);
    await this.mailer.send(ConfirmEmailMail, {
      to: link.email,
      data: { name: user?.name ?? 'there', url: link.url },
    });
  }

  markVerified(userId: string, email: string): Promise<boolean> {
    return this.users.markVerified(userId, email);
  }
}
