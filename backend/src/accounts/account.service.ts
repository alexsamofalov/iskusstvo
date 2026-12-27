import { Injectable } from '@nestjs/common';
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
  constructor(private readonly users: UsersRepository) {}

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

  /** After an email sign-up. The confirmation mail comes with the mail module. */
  async welcome(_user: User): Promise<void> {}
}
