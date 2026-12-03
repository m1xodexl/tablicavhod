#!/usr/bin/env node
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

if (existsSync(resolve(process.cwd(), '.env'))) {
  process.loadEnvFile(resolve(process.cwd(), '.env'));
}
if (!process.env.DATABASE_URL) throw new Error('Укажите DATABASE_URL в .env');
const databaseUrl = new URL(process.env.DATABASE_URL);
const databasePassword = decodeURIComponent(databaseUrl.password);
if (!databasePassword) throw new Error('Укажите пароль базы данных в DATABASE_URL');

const dataDir = resolve(process.cwd(), '.pgdata');

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'processing_user',
  password: databasePassword,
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
