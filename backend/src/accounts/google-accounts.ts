import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  OidcAccountResolver,
  PasswordHasher,
  SessionService,
  type OidcProfile,
  type OidcResolveContext,
} from '@nestjs/authentication';
import { normalizeEmail } from './user.js';
import { UsersRepository } from './users.repository.js';

/** A name for the account: Google's, else the address's local part; at most 80 code points. */
export function nameFrom(profile: Pick<OidcProfile, 'name' | 'email'>): string {
  const name =
    profile.name?.trim() || profile.email?.split('@')[0]?.trim() || 'Reader';
  // At most 80 code points (the column's check), and whole characters only: an emoji or an
  // accented letter is never cut in two.
  let kept = '';
  for (const { segment } of new Intl.Segmenter().segment(name)) {
    if (Array.from(kept + segment).length > 80) break;
    kept += segment;
  }
  return kept;
}

/**
 * Who a Google sign-in is, in this order:
 * 1. the user this Google account signed in as before;
 * 2. with "connect Google" on the account page, the signed-in user;
 * 3. the account with the address Google vouches for. If its owner never confirmed it, the
 *    sign-in claims it: the address is confirmed, the password whoever signed up set goes,
 *    and every session ends (account pre-hijacking);
 * 4. otherwise a new account with Google's name and address, confirmed, and a password made
 *    up that nobody knows (one can be set on the account page).
 * An address Google doesn't vouch for signs nobody in.
 */
@Injectable()
export class GoogleAccounts extends OidcAccountResolver {
  constructor(
    private readonly users: UsersRepository,
    private readonly hasher: PasswordHasher,
    private readonly sessions: SessionService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerHandler('oidc', this);
  }

  async resolveUser(
    profile: OidcProfile,
    _tokens: unknown,
    { linkTo }: OidcResolveContext = {},
  ): Promise<{ id: string } | null> {
    const { provider, subject } = profile;
    const email = profile.email ? normalizeEmail(profile.email) : null;
    const known = await this.users.findByIdentity(provider, subject);
    if (known) {
      if (linkTo && known.id !== linkTo.id)
        throw new ConflictException(
          'This Google account is connected to another pagesiq account',
        );
      return known;
    }
    if (linkTo) {
      await this.users.linkIdentity({
        provider,
        subject,
        userId: linkTo.id,
        email,
      });
      return linkTo;
    }
    if (!email || !profile.emailVerified) return null;

    const existing = await this.users.findByEmail(email);
    if (existing) {
      await this.users.transaction(async (tx) => {
        await this.users.linkIdentity(
          { provider, subject, userId: existing.id, email },
          tx,
        );
        if (!existing.emailVerified)
          await this.users.claimByVerifiedEmail(existing.id, tx);
      });
      if (!existing.emailVerified) await this.sessions.revokeAll(existing.id);
      return existing;
    }

    const passwordHash = await this.hasher.hash(
      randomBytes(32).toString('base64url'),
    );
    return this.users.transaction(async (tx) => {
      const user = await this.users.create(
        {
          email,
          name: nameFrom(profile),
          passwordHash,
          passwordGenerated: true,
          verified: true,
        },
        tx,
      );
      await this.users.linkIdentity(
        { provider, subject, userId: user.id, email },
        tx,
      );
      return user;
    });
  }
}
