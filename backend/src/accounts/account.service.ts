import { Injectable, Logger } from '@nestjs/common';
import { EmailVerificationService } from '@nestjs/authentication';
import { InjectDisk, type StorageDisk } from '@nestjs/storage';
import { PUBLIC_DISK } from '../storage/storage.config.js';
import { PUBLIC_CACHE_CONTROL } from '../uploads/uploads.constants.js';
import { avatarKey, processAvatar } from './avatar.js';
import type { User } from './user.js';
import { UsersRepository } from './users.repository.js';

/** What the API shows of an account. */
export interface AccountView {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  country: string | null;
  /** The picture's public URL, or null. */
  avatar: string | null;
  hasPassword: boolean;
  providers: string[];
}

@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly verification: EmailVerificationService,
    @InjectDisk(PUBLIC_DISK) private readonly publicDisk: StorageDisk,
  ) {}

  async view(user: User): Promise<AccountView> {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      country: user.country,
      avatar: user.avatar
        ? this.publicDisk.url(avatarKey(user.id, user.avatar))
        : null,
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

  /**
   * Stores a new avatar (or none, with `null`) and deletes the old file. Each picture gets a
   * new name, so a browser never shows a cached old one.
   * @throws InvalidAvatarError when the bytes aren't a picture
   */
  async setAvatar(user: User, body: Uint8Array | null): Promise<User> {
    let file: string | null = null;
    if (body) {
      const avatar = await processAvatar(body);
      await this.publicDisk.put(avatarKey(user.id, avatar.key), avatar.body, {
        contentType: 'image/avif',
        cacheControl: PUBLIC_CACHE_CONTROL,
      });
      file = avatar.key;
    }
    await this.users.setAvatar(user.id, file);
    if (user.avatar && user.avatar !== file)
      await this.publicDisk
        .delete(avatarKey(user.id, user.avatar))
        .catch((error: unknown) =>
          this.logger.warn(
            `Could not delete the old avatar of user ${user.id}: ${String(error)}`,
          ),
        );
    return { ...user, avatar: file };
  }
}
