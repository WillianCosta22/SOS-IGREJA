import { loadEnv } from '../config/env.js';
import { createDatabaseConnection, runMigrations } from './client.js';

async function main() {
  const env = loadEnv();
  // Best practice Neon: usar conexão direta (non-pooled) para migrações de schema.
  const migrationUrl = env.DATABASE_URL_UNPOOLED || env.DATABASE_URL;
  const conn = await createDatabaseConnection({
    databaseUrl: migrationUrl,
    usePglite: env.USE_PGLITE,
    pgliteDataDir: env.PGLITE_DATA_DIR,
  });
  try {
    const applied = await runMigrations(conn);
    console.log(
      applied.length > 0
        ? `Migrações aplicadas (${conn.driver}${env.NEON_BRANCH ? ` / branch ${env.NEON_BRANCH}` : ''}): ${applied.join(', ')}`
        : `Nenhuma migração pendente (${conn.driver}${env.NEON_BRANCH ? ` / branch ${env.NEON_BRANCH}` : ''}).`,
    );
  } finally {
    await conn.close();
  }
}

main().catch((err) => {
  console.error('Erro ao executar migrações:', err);
  process.exit(1);
});
