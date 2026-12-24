const fs = require('fs');
const cp = require('child_process');
const path = require('path');

const distMigrate = path.join(__dirname, '..', 'dist', 'db', 'migrate.js');
const result = fs.existsSync(distMigrate)
  ? cp.spawnSync(process.execPath, [distMigrate], { stdio: 'inherit' })
  : cp.spawnSync('tsx', ['src/db/migrate.ts'], { stdio: 'inherit', shell: true });
process.exit(result.status ?? 1);
