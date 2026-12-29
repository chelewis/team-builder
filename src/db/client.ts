import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set.');
  return drizzle(new Pool({ connectionString: url, max: 10 }), { schema });
}

export type Db = ReturnType<typeof connect>;

// One pool per process, also across hot reloads in development.
const store = globalThis as typeof globalThis & { teamBuilderDb?: Db };
export const db = (): Db => (store.teamBuilderDb ??= connect());
