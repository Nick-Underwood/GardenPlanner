import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { db } from './index.js';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const migrationsFolder = join(__dirname, 'migrations');

console.log('Running migrations from:', migrationsFolder);
migrate(db, { migrationsFolder });
console.log('Migrations complete.');
