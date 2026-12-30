import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  PasswordResetHandler,
  type PasswordResetAccount,
  type PasswordResetLink,
} from '@nestjs/authentication';
import { Mailer } from '@nestjs/mail';
import { ResetPasswordMail } from './mail/reset-password.mail.js';
import { UsersRepository } from './users.repository.js';

/** Finds the account behind an address, mails its reset link, stores the new password. */
@Injectable()
export class PasswordReset extends PasswordResetHandler {
  constructor(
    private readonly users: UsersRepository,
    private readonly mailer: Mailer,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerHandler('passwordReset', this);
  }

  async findUser(email: string): Promise<PasswordResetAccount | null> {
    const found = await this.users.findCredentials(email);
    return found
      ? {
          id: found.user.id,
          email: found.user.email,
          passwordHash: found.passwordHash,
        }
      : null;
  }

  async send(link: PasswordResetLink): Promise<void> {
    const user = await this.users.findById(link.userId);
    await this.mailer.send(ResetPasswordMail, {
      to: link.email,
      data: { name: user?.name ?? 'there', url: link.url },
    });
  }

  updatePassword(userId: string, passwordHash: string): Promise<void> {
    return this.users.setPasswordHash(userId, passwordHash);
  }
}
