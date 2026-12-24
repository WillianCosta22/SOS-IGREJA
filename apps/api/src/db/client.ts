import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import * as schema from './schema.js';

export type Database = NodePgDatabase<typeof schema>;

export interface DatabaseConnection {
  db: Database;
  executeRawSql: (statement: string) => Promise<void>;
  nextServerSeq: () => Promise<number>;
  ping: () => Promise<boolean>;
  close: () => Promise<void>;
  driver: 'postgres' | 'pglite';
}

export async function createDatabaseConnection(options: {
  databaseUrl?: string;
  usePglite?: boolean;
  pgliteDataDir?: string;
}): Promise<DatabaseConnection> {
  if (options.usePglite || (!options.databaseUrl && process.env.NODE_ENV !== 'production')) {
    const dataDir = options.pgliteDataDir === ':memory:' ? undefined : options.pgliteDataDir;
    const pglite = dataDir ? new PGlite(dataDir) : new PGlite();
    const db = drizzlePglite(pglite, { schema }) as unknown as Database;
    return {
      db,
      driver: 'pglite',
      executeRawSql: async (statement: string) => {
        await pglite.exec(statement);
      },
      nextServerSeq: async () => {
        const res = await pglite.query<{ seq: string }>(
          "SELECT nextval('sync_server_seq')::text AS seq",
        );
        return Number(res.rows[0]?.seq ?? 1);
      },
      ping: async () => {
        await pglite.query('SELECT 1');
        return true;
      },
      close: async () => {
        await pglite.close();
      },
    };
  }

  if (!options.databaseUrl) {
    throw new Error('DATABASE_URL é obrigatória para conexão com PostgreSQL.');
  }

  const isLocal =
    options.databaseUrl.includes('localhost') || options.databaseUrl.includes('127.0.0.1');
  const pool = new pg.Pool({
    connectionString: options.databaseUrl,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    ssl: isLocal ? undefined : { rejectUnauthorized: true },
  });

  const db = drizzlePg(pool, { schema });
  return {
    db,
    driver: 'postgres',
    executeRawSql: async (statement: string) => {
      await pool.query(statement);
    },
    nextServerSeq: async () => {
      const res = await db.execute(sql`SELECT nextval('sync_server_seq')::text AS seq`);
      const row = (res.rows as Array<{ seq?: string }>)[0];
      return Number(row?.seq ?? 1);
    },
    ping: async () => {
      await pool.query('SELECT 1');
      return true;
    },
    close: async () => {
      await pool.end();
    },
  };
}

export async function runMigrations(conn: DatabaseConnection): Promise<string[]> {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const migrationsDir = path.join(__dirname, 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  await conn.executeRawSql(
    `CREATE TABLE IF NOT EXISTS schema_migrations (version varchar(120) PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());`,
  );

  const appliedRes = await conn.db.execute(sql`SELECT version FROM schema_migrations`);
  const appliedSet = new Set(
    (appliedRes.rows as Array<{ version?: string }>).map((r) => r.version ?? ''),
  );

  const executed: string[] = [];
  for (const file of files) {
    if (appliedSet.has(file)) continue;
    const sqlText = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
    await conn.executeRawSql(sqlText);
    await conn.db.execute(
      sql`INSERT INTO schema_migrations (version) VALUES (${file}) ON CONFLICT (version) DO NOTHING`,
    );
    executed.push(file);
  }
  return executed;
}
