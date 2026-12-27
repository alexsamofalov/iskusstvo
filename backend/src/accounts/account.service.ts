import { Injectable, Logger } from '@nestjs/common';
import { EmailVerificationService } from '@nestjs/authentication';
import type { User } from './user.js';
import { UsersRepository } from './users.repository.js';

/** What the API shows of an account. */
export interface AccountView {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  country: string | null;
  hasPassword: boolean;
  providers: string[];
}

@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly verification: EmailVerificationService,
  ) {}

  async view(user: User): Promise<AccountView> {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      country: user.country,
      hasPassword: user.hasPassword,
      providers: await this.users.providersOf(user.id),
    };
  }

  /**
   * Mails the link that confirms the address, without waiting for it: the account works
   * already, and a slow or failing mail server must not fail the sign-up.
   */
  sendConfirmation(user: Pick<User, 'id' | 'email'>): void {
    this.verification
      .send(user)
      .catch((error: unknown) =>
        this.logger.error(
          `Could not mail the confirmation link to user ${user.id}`,
          error instanceof Error ? error.stack : error,
        ),
      );
  }
}
