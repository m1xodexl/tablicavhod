#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const envPath = resolve(process.cwd(), '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex <= 0) continue;

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim();
    if (!process.env[key]) process.env[key] = value;
  }
}

const dbUrl = process.env.DATABASE_URL ?? '';
const sandboxMode = process.env.SANDBOX_MODE === 'true';

if (!sandboxMode) {
  console.error('ОШИБКА: Сброс базы данных разрешён только при SANDBOX_MODE=true.');
  process.exit(1);
}

const isLocalDb =
  dbUrl.includes('localhost') ||
  dbUrl.includes('127.0.0.1') ||
  dbUrl.includes('processing_dev') ||
  dbUrl.includes('processing_test');

if (!isLocalDb) {
  console.error(
    'ОШИБКА: DATABASE_URL не указывает на локальную тестовую базу (localhost / processing_dev / processing_test). Сброс заблокирован.',
  );
  process.exit(1);
}

const forceYes = process.argv.includes('--yes');
if (!forceYes) {
  const prompt = createInterface({ input, output });
  const answer = await prompt.question(
    `ВНИМАНИЕ: Все данные в локальной БД (${dbUrl.replace(/:[^:@]+@/, ':***@')}) будут удалены и пересозданы.\nВведите "RESET" для подтверждения: `,
  );
  prompt.close();
  if (answer.trim() !== 'RESET') {
    console.log('Сброс отменён.');
    process.exit(0);
  }
}

console.log('Сброс базы данных и повторное заполнение...');
execSync('npm --workspace=apps/api run db:reset:force', { stdio: 'inherit' });
console.log('База данных успешно сброшена и заполнена демонстрационными данными.');
