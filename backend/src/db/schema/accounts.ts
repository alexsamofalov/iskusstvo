import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { id, timestamps } from './columns.js';

const at = (name: string) => timestamp(name, { withTimezone: true });

/**
 * People with an account. The address is stored trimmed, lowercased and in Unicode NFC, the
 * form the authentication module looks addresses up in.
 */
export const users = pgTable(
  'users',
  {
    id: id(),
    email: text('email').notNull(),
    /** When the owner proved the address (the link in the confirmation mail, or Google). */
    emailVerifiedAt: at('email_verified_at'),
    name: text('name').notNull(),
    /** ISO 3166-1 alpha-2, optional. */
    country: text('country'),
    /** scrypt, from PasswordHasher; null for an account whose password was dropped. */
    passwordHash: text('password_hash'),
    /** The password was made up at a Google sign-up: nobody knows it, so none is asked to change it. */
    passwordGenerated: boolean('password_generated').notNull().default(false),
    /** Storage key of the avatar under public/, or null. */
    avatar: text('avatar'),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('users_email_key').on(t.email),
    check(
      'users_email_check',
      sql`${t.email} = lower(${t.email}) AND ${t.email} LIKE '%_@_%'`,
    ),
    check('users_name_check', sql`length(${t.name}) BETWEEN 1 AND 80`),
    check('users_country_check', sql`${t.country} ~ '^[A-Z]{2}$'`),
  ],
);

/** Accounts at an identity provider (Google) signed in as a user: by (provider, subject), never email. */
export const userIdentities = pgTable(
  'user_identities',
  {
    provider: text('provider').notNull(),
    subject: text('subject').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    email: text('email'),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.subject] }),
    index('user_identities_user_id_idx').on(t.userId),
  ],
);

/*
 * The authentication module's stores. Their user ids are plain text with no foreign key: the
 * module's contract tests use ids of their own, and a session whose user is gone ends itself
 * (SessionAuth finds no user).
 */

/** Browser sessions, by the SHA-256 of the cookie's token (SessionStore). */
export const authSessions = pgTable(
  'auth_sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    createdAt: at('created_at').notNull(),
    expiresAt: at('expires_at').notNull(),
    lastActiveAt: at('last_active_at').notNull(),
    mfa: text('mfa'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  },
  (t) => [
    index('auth_sessions_user_id_idx').on(t.userId),
    index('auth_sessions_expires_at_idx').on(t.expiresAt),
  ],
);

/** Google logins between the redirect and the callback, by `state` (OidcStateStore). */
export const authOidcStates = pgTable(
  'auth_oidc_states',
  {
    state: text('state').primaryKey(),
    provider: text('provider').notNull(),
    nonce: text('nonce'),
    codeVerifier: text('code_verifier').notNull(),
    redirectTo: text('redirect_to'),
    linkUserId: text('link_user_id'),
    linkSessionId: text('link_session_id'),
    createdAt: at('created_at').notNull(),
    expiresAt: at('expires_at').notNull(),
  },
  (t) => [index('auth_oidc_states_expires_at_idx').on(t.expiresAt)],
);

/** Password reset and email confirmation links, by the SHA-256 of the token (EmailTokenStore). */
export const authEmailTokens = pgTable(
  'auth_email_tokens',
  {
    id: text('id').primaryKey(),
    purpose: text('purpose').notNull(),
    userId: text('user_id').notNull(),
    email: text('email').notNull(),
    fingerprint: text('fingerprint'),
    createdAt: at('created_at').notNull(),
    expiresAt: at('expires_at').notNull(),
  },
  (t) => [
    index('auth_email_tokens_user_idx').on(t.userId, t.purpose),
    index('auth_email_tokens_expires_at_idx').on(t.expiresAt),
    check(
      'auth_email_tokens_purpose_check',
      sql`${t.purpose} IN ('password-reset', 'email-verification')`,
    ),
  ],
);
