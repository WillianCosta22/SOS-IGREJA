import { loadEnv } from '../config/env.js';
import { createDatabaseConnection, runMigrations } from './client.js';
import { seedBootstrapAdmin, seedCatalog } from './seed-lib.js';

async function main() {
  const env = loadEnv();
  // Best practice Neon: usar conexão direta (non-pooled) ao aplicar migrações/seed inicial.
  const seedUrl = env.DATABASE_URL_UNPOOLED || env.DATABASE_URL;
  const conn = await createDatabaseConnection({
    databaseUrl: seedUrl,
    usePglite: env.USE_PGLITE,
    pgliteDataDir: env.PGLITE_DATA_DIR,
  });
  try {
    await runMigrations(conn);
    await seedCatalog(conn);
    const adminCreated = await seedBootstrapAdmin(conn, {
      name: env.ADMIN_NAME,
      email: env.ADMIN_EMAIL,
      password: env.ADMIN_PASSWORD,
    });
    console.log(
      `Seed concluído (${conn.driver}${env.NEON_BRANCH ? ` / branch ${env.NEON_BRANCH}` : ''}). Administrador inicial criado: ${adminCreated ? 'sim' : 'não (não informado ou já existente)'}.`,
    );
  } finally {
    await conn.close();
  }
}

main().catch((err) => {
  console.error('Erro ao executar seed:', err);
  process.exit(1);
});
