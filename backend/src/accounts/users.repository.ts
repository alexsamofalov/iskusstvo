import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { DRIZZLE, type Database, type DbExecutor } from '../db/db.module.js';
import { users, userIdentities } from '../db/schema/index.js';
import type { User } from './user.js';

type Row = typeof users.$inferSelect;

function toUser(row: Row): User {
  return {
    id: row.id,
    email: row.email,
    emailVerified: row.emailVerifiedAt !== null,
    name: row.name,
    country: row.country,
    avatar: row.avatar,
    // A password made up at a Google sign-up is one nobody knows.
    hasPassword: row.passwordHash !== null && !row.passwordGenerated,
  };
}

/** Unique violation on the address: someone already has an account with it. */
export class EmailTakenError extends Error {
  constructor() {
    super('An account with this email already exists');
  }
}

@Injectable()
export class UsersRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async findById(id: string): Promise<User | null> {
    const [row] = await this.db.select().from(users).where(eq(users.id, id));
    return row ? toUser(row) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email));
    return row ? toUser(row) : null;
  }

  /** The user and their password hash, for checking a password; `email` already normalized. */
  async findCredentials(
    email: string,
  ): Promise<{ user: User; passwordHash: string | null } | null> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email));
    return row ? { user: toUser(row), passwordHash: row.passwordHash } : null;
  }

  async passwordHashOf(id: string): Promise<string | null> {
    const [row] = await this.db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, id));
    return row?.passwordHash ?? null;
  }

  /** @throws EmailTakenError when the address has an account */
  async create(
    input: {
      email: string;
      name: string;
      country?: string | null;
      passwordHash: string | null;
      verified?: boolean;
      passwordGenerated?: boolean;
    },
    db: DbExecutor = this.db,
  ): Promise<User> {
    try {
      const [row] = await db
        .insert(users)
        .values({
          email: input.email,
          name: input.name,
          country: input.country ?? null,
          passwordHash: input.passwordHash,
          passwordGenerated: input.passwordGenerated ?? false,
          emailVerifiedAt: input.verified ? new Date() : null,
        })
        .returning();
      return toUser(row!);
    } catch (error) {
      if ((error as { cause?: { code?: string } }).cause?.code === '23505')
        throw new EmailTakenError();
      throw error;
    }
  }

  async updateProfile(
    id: string,
    profile: { name: string; country: string | null },
  ): Promise<User | null> {
    const [row] = await this.db
      .update(users)
      .set(profile)
      .where(eq(users.id, id))
      .returning();
    return row ? toUser(row) : null;
  }

  async setPasswordHash(
    id: string,
    passwordHash: string | null,
    db: DbExecutor = this.db,
  ): Promise<void> {
    await db
      .update(users)
      .set({ passwordHash, passwordGenerated: false })
      .where(eq(users.id, id));
  }

  /** Marks the address verified, only while it is still `email`; whether it is now. */
  async markVerified(
    id: string,
    email: string,
    db: DbExecutor = this.db,
  ): Promise<boolean> {
    const rows = await db
      .update(users)
      .set({ emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())` })
      .where(and(eq(users.id, id), eq(users.email, email)))
      .returning({ id: users.id });
    return rows.length > 0;
  }

  /**
   * Google proved the address of an account nobody had confirmed: whoever set its password
   * never proved they own it, so the password goes and the address counts as confirmed.
   */
  async claimByVerifiedEmail(
    id: string,
    db: DbExecutor = this.db,
  ): Promise<void> {
    await db
      .update(users)
      .set({
        emailVerifiedAt: new Date(),
        passwordHash: null,
        passwordGenerated: false,
      })
      .where(eq(users.id, id));
  }

  async setAvatar(id: string, avatar: string | null): Promise<void> {
    await this.db.update(users).set({ avatar }).where(eq(users.id, id));
  }

  async findByIdentity(
    provider: string,
    subject: string,
  ): Promise<User | null> {
    const [row] = await this.db
      .select({ user: users })
      .from(userIdentities)
      .innerJoin(users, eq(users.id, userIdentities.userId))
      .where(
        and(
          eq(userIdentities.provider, provider),
          eq(userIdentities.subject, subject),
        ),
      );
    return row ? toUser(row.user) : null;
  }

  async linkIdentity(
    identity: {
      provider: string;
      subject: string;
      userId: string;
      email: string | null;
    },
    db: DbExecutor = this.db,
  ): Promise<void> {
    await db.insert(userIdentities).values(identity).onConflictDoNothing();
  }

  async providersOf(id: string): Promise<string[]> {
    const rows = await this.db
      .select({ provider: userIdentities.provider })
      .from(userIdentities)
      .where(eq(userIdentities.userId, id));
    return rows.map((r) => r.provider);
  }

  transaction<T>(work: (tx: DbExecutor) => Promise<T>): Promise<T> {
    return this.db.transaction(work);
  }
}
