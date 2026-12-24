import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDatabaseConnection, runMigrations } from './db/client.js';
import { seedBootstrapAdmin, seedCatalog } from './db/seed-lib.js';

async function start() {
  const env = loadEnv();
  const conn = await createDatabaseConnection({
    databaseUrl: env.DATABASE_URL,
    usePglite: env.USE_PGLITE,
    pgliteDataDir: env.PGLITE_DATA_DIR,
  });

  // Ensure schema and initial catalog exist in embedded dev mode
  if (conn.driver === 'pglite') {
    await runMigrations(conn);
    await seedCatalog(conn);
    await seedBootstrapAdmin(conn, {
      name: env.ADMIN_NAME,
      email: env.ADMIN_EMAIL,
      password: env.ADMIN_PASSWORD,
    });
  }

  const app = await buildApp(conn, env);

  const shutdown = async () => {
    await app.close();
    await conn.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: env.PORT, host: env.HOST });
  console.log(`SOS Igreja API rodando em http://${env.HOST}:${env.PORT} (docs: /docs, db: ${conn.driver})`);
}

start().catch((err) => {
  console.error('Falha ao iniciar SOS Igreja API:', err);
  process.exit(1);
});
