import { UseGuards } from '@nestjs/common';
import {
  Authenticate,
  AuthenticationGuard,
  CurrentUser,
} from '@nestjs/authentication';
import { Query, Resolver } from '@nestjs/graphql';
import { AccountModel } from './account.model.js';
import { AccountService } from './account.service.js';
import type { User } from './user.js';

@Resolver(() => AccountModel)
@UseGuards(AuthenticationGuard)
export class AccountResolver {
  constructor(private readonly accounts: AccountService) {}

  @Authenticate({ optional: true })
  @Query(() => AccountModel, {
    nullable: true,
    description: 'Who is signed in on this browser; null for a guest',
  })
  me(@CurrentUser() user: User | null): Promise<AccountModel> | null {
    return user ? this.accounts.view(user) : null;
  }
}
