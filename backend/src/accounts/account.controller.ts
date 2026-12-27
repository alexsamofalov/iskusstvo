import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  HttpCode,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  UsePipes,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import {
  Authenticate,
  AuthenticationGuard,
  CurrentSession,
  CurrentUser,
  PasswordHasher,
  SessionService,
  type SessionRecord,
} from '@nestjs/authentication';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { z } from 'zod';
import { AccountService } from './account.service.js';
import {
  changePasswordSchema,
  fieldErrors,
  profileSchema,
} from './auth.schemas.js';
import { AVATAR_MAX_BYTES, InvalidAvatarError } from './avatar.js';
import type { User } from './user.js';
import { UsersRepository } from './users.repository.js';

/** The signed-in user's own account: name, country, password, avatar. */
@Controller('account')
@UseGuards(AuthenticationGuard, ThrottlerGuard)
@Authenticate()
@UsePipes(new StandardSchemaValidationPipe({ exceptionFactory: fieldErrors }))
export class AccountController {
  constructor(
    private readonly users: UsersRepository,
    private readonly accounts: AccountService,
    private readonly hasher: PasswordHasher,
    private readonly sessions: SessionService,
  ) {}

  @Patch('profile')
  async updateProfile(
    @CurrentUser() user: User,
    @Body({ schema: profileSchema }) body: z.output<typeof profileSchema>,
  ) {
    const updated = await this.users.updateProfile(user.id, body);
    return this.accounts.view(updated!);
  }

  /**
   * Changes the password, or sets one for an account that has none (signed up with Google).
   * Every other session ends; this one stays.
   */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(204)
  @Post('password')
  async changePassword(
    @CurrentUser() user: User,
    @CurrentSession() session: SessionRecord,
    @Body({ schema: changePasswordSchema })
    body: z.output<typeof changePasswordSchema>,
  ): Promise<void> {
    if (user.hasPassword) {
      const hash = await this.users.passwordHashOf(user.id);
      if (
        !body.current ||
        !(await this.hasher.verify(body.current, hash ?? undefined))
      )
        throw new BadRequestException({
          message: 'Check the form',
          fields: { current: 'That isn’t your current password' },
        });
    }
    await this.users.setPasswordHash(
      user.id,
      await this.hasher.hash(body.password),
    );
    await this.sessions.revokeAll(user.id, { except: session.id });
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('avatar')
  @UseInterceptors(
    FileInterceptor('avatar', {
      limits: { fileSize: AVATAR_MAX_BYTES, files: 1 },
    }),
  )
  async uploadAvatar(
    @CurrentUser() user: User,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    if (!file) throw new BadRequestException('Choose a picture');
    try {
      return this.accounts.view(
        await this.accounts.setAvatar(user, file.buffer),
      );
    } catch (error) {
      if (error instanceof InvalidAvatarError)
        throw new BadRequestException(error.message);
      throw error;
    }
  }

  @Delete('avatar')
  async removeAvatar(@CurrentUser() user: User) {
    return this.accounts.view(await this.accounts.setAvatar(user, null));
  }
}
