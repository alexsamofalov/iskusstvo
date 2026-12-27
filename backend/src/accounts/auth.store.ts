import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  AuthenticationStorage,
  type EmailTokenPurpose,
  type EmailTokenRecord,
  type EmailTokenStore,
  type OidcStateStore,
  type OidcTransaction,
  type SessionRecord,
  type SessionStore,
} from '@nestjs/authentication';
import { and, eq, lt, lte, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { DRIZZLE, type Database } from '../db/db.module.js';
import {
  authEmailTokens,
  authOidcStates,
  authSessions,
} from '../db/schema/index.js';

/** The most pending Google logins and emailed tokens kept, per kind: anyone can start one. */
export const AUTH_STORE_MAX_PENDING = Symbol('AUTH_STORE_MAX_PENDING');

/** Absent, never null: the module's records leave optional fields out. */
const opt = <T>(value: T | null): T | undefined => value ?? undefined;

function toSession(row: typeof authSessions.$inferSelect): SessionRecord {
  return {
    id: row.id,
    userId: row.userId,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    lastActiveAt: row.lastActiveAt,
    ...(row.mfa && { mfa: row.mfa as SessionRecord['mfa'] }),
    ...(row.metadata && { metadata: row.metadata }),
  };
}

/**
 * The authentication module's sessions, Google logins in progress and emailed tokens, in
 * Postgres. Every one-time read is one `DELETE … RETURNING`, so a link or a callback is
 * accepted once however many requests race for it.
 */
@Injectable()
export class DrizzleAuthenticationStore
  implements SessionStore, OidcStateStore, EmailTokenStore
{
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    @Optional() storage?: AuthenticationStorage,
    @Optional()
    @Inject(AUTH_STORE_MAX_PENDING)
    private readonly maxPending = 10_000,
  ) {
    storage?.registerSource({
      sessions: this,
      oidcStates: this,
      emailTokens: this,
    });
  }

  // Sessions

  async getSession(id: string): Promise<SessionRecord | undefined> {
    const [row] = await this.db
      .select()
      .from(authSessions)
      .where(eq(authSessions.id, id));
    return row ? toSession(row) : undefined;
  }

  async createSession(record: SessionRecord): Promise<void> {
    await this.db.insert(authSessions).values({
      id: record.id,
      userId: record.userId,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
      lastActiveAt: record.lastActiveAt,
      mfa: record.mfa ?? null,
      metadata: record.metadata ?? null,
    });
    await this.db
      .delete(authSessions)
      .where(lte(authSessions.expiresAt, record.createdAt));
  }

  async touchSession(id: string, lastActiveAt: Date): Promise<void> {
    await this.db
      .update(authSessions)
      .set({ lastActiveAt })
      .where(
        and(
          eq(authSessions.id, id),
          lt(authSessions.lastActiveAt, lastActiveAt),
        ),
      );
  }

  async deleteSession(id: string): Promise<boolean> {
    const rows = await this.db
      .delete(authSessions)
      .where(eq(authSessions.id, id))
      .returning({ id: authSessions.id });
    return rows.length > 0;
  }

  async listUserSessions(userId: string): Promise<SessionRecord[]> {
    const rows = await this.db
      .select()
      .from(authSessions)
      .where(eq(authSessions.userId, userId));
    return rows.map(toSession);
  }

  async deleteUserSessions(userId: string): Promise<void> {
    await this.db.delete(authSessions).where(eq(authSessions.userId, userId));
  }

  // Google logins in progress

  async saveOidcState(t: OidcTransaction): Promise<void> {
    await this.db.insert(authOidcStates).values({
      state: t.state,
      provider: t.provider,
      nonce: t.nonce ?? null,
      codeVerifier: t.codeVerifier,
      redirectTo: t.redirectTo ?? null,
      linkUserId: t.link?.userId ?? null,
      linkSessionId: t.link?.sessionId ?? null,
      createdAt: t.createdAt,
      expiresAt: t.expiresAt,
    });
    await this.bound(
      authOidcStates,
      authOidcStates.state,
      authOidcStates.expiresAt,
      t.createdAt,
    );
  }

  async consumeOidcState(state: string): Promise<OidcTransaction | undefined> {
    const [row] = await this.db
      .delete(authOidcStates)
      .where(eq(authOidcStates.state, state))
      .returning();
    if (!row) return undefined;
    return {
      state: row.state,
      provider: row.provider,
      nonce: opt(row.nonce),
      codeVerifier: row.codeVerifier,
      redirectTo: opt(row.redirectTo),
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      ...(row.linkUserId &&
        row.linkSessionId && {
          link: { userId: row.linkUserId, sessionId: row.linkSessionId },
        }),
    };
  }

  // Emailed tokens: password reset and email confirmation

  async saveEmailToken(record: EmailTokenRecord): Promise<void> {
    await this.db.insert(authEmailTokens).values({
      id: record.id,
      purpose: record.purpose,
      userId: record.userId,
      email: record.email,
      fingerprint: record.fingerprint ?? null,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
    });
    await this.bound(
      authEmailTokens,
      authEmailTokens.id,
      authEmailTokens.expiresAt,
      record.createdAt,
    );
  }

  async consumeEmailToken(
    id: string,
    purpose: EmailTokenPurpose,
  ): Promise<EmailTokenRecord | undefined> {
    const [row] = await this.db
      .delete(authEmailTokens)
      .where(
        and(eq(authEmailTokens.id, id), eq(authEmailTokens.purpose, purpose)),
      )
      .returning();
    if (!row) return undefined;
    return {
      id: row.id,
      purpose: row.purpose as EmailTokenPurpose,
      userId: row.userId,
      email: row.email,
      fingerprint: opt(row.fingerprint),
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    };
  }

  async deleteUserEmailTokens(
    userId: string,
    purpose: EmailTokenPurpose,
  ): Promise<void> {
    await this.db
      .delete(authEmailTokens)
      .where(
        and(
          eq(authEmailTokens.userId, userId),
          eq(authEmailTokens.purpose, purpose),
        ),
      );
  }

  /** Drops what expired by `now`, then, past the cap, what expires first. */
  private async bound(
    table: PgTable,
    key: PgColumn,
    expiresAt: PgColumn,
    now: Date,
  ) {
    await this.db.delete(table).where(lte(expiresAt, now));
    await this.db.execute(sql`
      DELETE FROM ${table} WHERE ${key} IN (
        SELECT ${key} FROM ${table} ORDER BY ${expiresAt} DESC, ${key} OFFSET ${this.maxPending}
      )`);
  }
}
