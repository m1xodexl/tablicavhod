import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function loadRootEnv(): void {
  const candidates = [resolve(process.cwd(), '.env'), resolve(process.cwd(), '..', '..', '.env')];
  for (const envPath of candidates) {
    if (!existsSync(envPath)) continue;
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const separatorIndex = trimmed.indexOf('=');
      if (separatorIndex <= 0) continue;
      const key = trimmed.slice(0, separatorIndex).trim();
      const value = trimmed.slice(separatorIndex + 1).trim();
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
    break;
  }
}

export function getAppConfig() {
  return {
    host: process.env.API_HOST ?? '127.0.0.1',
    port: Number(process.env.API_PORT ?? 3001),
    frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
    storagePath: resolve(process.cwd(), '..', '..', process.env.STORAGE_PATH ?? 'storage'),
    sandboxMode: process.env.SANDBOX_MODE !== 'false',
    simulatorEnabled: process.env.SIMULATOR_ENABLED !== 'false',
    nodeEnv: process.env.NODE_ENV ?? 'development',
  };
}
