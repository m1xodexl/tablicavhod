#!/usr/bin/env node
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const dataDir = resolve(process.cwd(), '.pgdata');

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'processing_user',
  password: 'CHANGE_ME',
  port: 5432,
  persistent: true,
});

if (!existsSync(resolve(dataDir, 'PG_VERSION'))) {
  await pg.initialise();
}
await pg.start();

try {
  await pg.createDatabase('processing_dev');
} catch {
  // database already exists
}

console.log('Embedded PostgreSQL запущен на localhost:5432 (БД: processing_dev)');

const shutdown = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
