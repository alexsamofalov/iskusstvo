import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { sql } from 'drizzle-orm';
import { DrizzleAuthenticationStore } from '../../src/accounts/auth.store.js';
import { CoreModule } from '../../src/core.module.js';
import { DRIZZLE, type Database } from '../../src/db/db.module.js';

describe('DrizzleAuthenticationStore (Postgres)', () => {
  let app: INestApplicationContext;
  let db: Database;

  beforeAll(async () => {
    app = await (
      await Test.createTestingModule({ imports: [CoreModule] }).compile()
    ).init();
    db = app.get(DRIZZLE);
  });

  afterAll(async () => {
    await app?.close();
  });

  // The module's own suite: atomic one-time reads, bounded pending rows, absent optionals.
  const cases = authenticationStoreContract(
    async () => {
      await db.execute(
        sql`TRUNCATE auth_sessions, auth_oidc_states, auth_email_tokens`,
      );
      const store = new DrizzleAuthenticationStore(db, undefined, 3);
      return { sessions: store, oidcStates: store, emailTokens: store };
    },
    {
      contracts: ['sessions', 'oidcStates', 'emailTokens'],
      concurrent: true,
      maxPending: 3,
    },
  );

  it.each(cases.map((c) => [c.name, c] as const))('%s', async (_name, c) => {
    await c.run();
  });
});
