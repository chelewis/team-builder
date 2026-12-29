/** Applies the migrations in ./drizzle to DATABASE_URL. */
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

try {
  process.loadEnvFile();
} catch {
  // No .env file: use the environment as it is.
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
await migrate(drizzle(pool), { migrationsFolder: 'drizzle' });
await pool.end();
console.log('Database is up to date.');
