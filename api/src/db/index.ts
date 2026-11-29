import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import * as schema from './schema.js';
import { initSchema } from './init.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.DATABASE_PATH ?? process.env.DB_PATH ?? '/data/garden.db';

// Ensure the data directory exists
mkdirSync(dirname(dbPath), { recursive: true });

const sqlite = new Database(dbPath);

// Create all tables on first run (idempotent — IF NOT EXISTS)
initSchema(sqlite);

export const db = drizzle(sqlite, { schema });
export type Db = typeof db;

// Apply drizzle-kit migrations (idempotent) to keep schema up to date
try {
  migrate(db, { migrationsFolder: join(__dirname, 'migrations') });
} catch (err) {
  // Non-fatal: log and continue — init.ts already ensured tables exist
  console.warn('[db] Migration warning (non-fatal):', err);
}
