import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

/** Public client settings, read from the repository's .env (they are already public in the site's code). */
function publicEnv() {
  const text = readFileSync(join(import.meta.dirname, '..', '.env'), 'utf8');
  const get = (key: string) => text.match(new RegExp(`^${key}="?([^"\\n]+)"?`, 'm'))?.[1] ?? '';
  return { url: process.env.TESTER_SUPABASE_URL ?? get('VITE_SUPABASE_URL'), key: process.env.TESTER_SUPABASE_KEY ?? get('VITE_SUPABASE_PUBLISHABLE_KEY') };
}

/** Signs in the fixed test broker through tester-session (SMS codes cannot be read by a robot). */
export async function signInTestBroker(page: Page) {
  const secret = process.env.TESTER_SESSION_SECRET;
  if (!secret) throw new Error('חסר הסוד TESTER_SESSION_SECRET');
  const { url, key } = publicEnv();
  const response = await fetch(`${url}/functions/v1/tester-session`, { method: 'POST', headers: { 'x-tester-secret': secret, apikey: key, 'Content-Type': 'application/json' }, body: '{}' });
  const body = await response.json().catch(() => ({})) as { token_hash?: string; error?: string };
  if (!body.token_hash) throw new Error(`כניסת הבודק נכשלה (${response.status} ${body.error ?? ''})`);
  const client = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await client.auth.verifyOtp({ token_hash: body.token_hash, type: 'magiclink' });
  if (error || !data.session) throw new Error('אימות הכניסה של הבודק נכשל');
  const ref = new URL(url).hostname.split('.')[0];
  const session = JSON.stringify(data.session);
  await page.addInitScript(([storageKey, value]) => { if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, value); }, [`sb-${ref}-auth-token`, session] as const);
}
