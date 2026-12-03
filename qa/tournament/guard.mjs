import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { loadEnvConfig } = createRequire(resolve('package.json'))('@next/env');
export function requireLoopback(raw) {
  const u = new URL(raw);
  if (u.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) || u.username || u.password)
    throw new Error('T6 forbids remote targets: both app and Supabase must use loopback HTTP.');
}
export function assertLocal(baseURL) {
  requireLoopback(baseURL);
  if (process.env.NODE_ENV === 'test') throw new Error('Run T6 with NODE_ENV unset or production so the guard and production server use the same env files.');
  // Match Next production precedence, including .env.production.local and variable expansion.
  const { combinedEnv } = loadEnvConfig(process.cwd(), false);
  requireLoopback(combinedEnv.NEXT_PUBLIC_SUPABASE_URL ?? '');
}
