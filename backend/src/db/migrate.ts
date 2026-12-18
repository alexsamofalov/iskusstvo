// Applies pending SQL migrations from ./drizzle and exits.
// Self-contained on purpose (no relative imports): runs directly with `node src/db/migrate.ts`
// (Node strips TypeScript types natively) and, compiled, as `node dist/db/migrate.js` in production.
// In Kubernetes this is what a migration Job / initContainer runs.
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const migrationsFolder = process.env.MIGRATIONS_DIR ?? 'drizzle';
const pool = new pg.Pool({ connectionString: url, max: 1 });

try {
  await migrate(drizzle(pool), { migrationsFolder });
  console.log(`✓ migrations applied from ./${migrationsFolder}`);
} catch (error) {
  console.error('✗ migration failed:', error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
