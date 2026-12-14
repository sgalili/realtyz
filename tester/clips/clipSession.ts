import { createClient } from '@supabase/supabase-js';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { installClipLayer } from './clipKit';

function publicEnv() {
  if (process.env.TESTER_SUPABASE_URL && process.env.TESTER_SUPABASE_KEY) return { url: process.env.TESTER_SUPABASE_URL, key: process.env.TESTER_SUPABASE_KEY };
  const text = readFileSync(join(import.meta.dirname, '..', '..', '.env'), 'utf8');
  const get = (key: string) => text.match(new RegExp(`^${key}="?([^"\\n]+)"?`, 'm'))?.[1] ?? '';
  return { url: process.env.TESTER_SUPABASE_URL ?? get('VITE_SUPABASE_URL'), key: process.env.TESTER_SUPABASE_KEY ?? get('VITE_SUPABASE_PUBLISHABLE_KEY') };
}

const TUTORIAL_IDS = ['page:/affiliate-network', 'page:/campaigns', 'page:/command-center', 'page:/dashboard', 'page:/deal-room', 'page:/developer-dashboard', 'page:/inbox', 'page:/lead-crm', 'page:/my-ads', 'page:/owner/properties', 'page:/profile', 'page:/properties', 'page:/public-listings', 'page:/wallet'];

/** Signs in the test broker, hides first time explainers and blurs every contact name the account holds. */
export async function startClip(page: Page, title = '') {
  const secretFile = join(process.cwd(), '.tester-secret');
  const secret = process.env.TESTER_SESSION_SECRET ?? (existsSync(secretFile) ? readFileSync(secretFile, 'utf8').trim() : '');
  if (!secret) throw new Error('חסר הסוד TESTER_SESSION_SECRET');
  const { url, key } = publicEnv();
  const response = await fetch(`${url}/functions/v1/tester-session`, { method: 'POST', headers: { 'x-tester-secret': secret, apikey: key, 'Content-Type': 'application/json' }, body: '{}' });
  const { token_hash } = await response.json() as { token_hash?: string };
  if (!token_hash) throw new Error(`כניסת הבודק נכשלה (${response.status})`);
  const client = createClient(url, key, { auth: { persistSession: false } });
  const { data } = await client.auth.verifyOtp({ token_hash, type: 'magiclink' });
  if (!data.session) throw new Error('אימות הכניסה של הבודק נכשל');
  const names = new Set<string>();
  const leads = await client.from('leads').select('full_name').limit(2000);
  // Full names and first names, matched later as whole words only.
  const addName = (full: string) => { const clean = full.trim(); if (clean.length > 2) names.add(clean); const first = clean.split(/\s+/)[0]; if (first && first.length > 2) names.add(first); };
  for (const row of leads.data ?? []) if (row.full_name) addName(String(row.full_name));
  const profile = await client.from('profiles').select('full_name').eq('id', data.session.user.id).maybeSingle();
  if (profile.data?.full_name) addName(String(profile.data.full_name));
  const ref = new URL(url).hostname.split('.')[0];
  const uid = data.session.user.id;
  await page.addInitScript(([storageKey, value, tutorialsKey, ids]) => {
    if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, value);
    localStorage.setItem(tutorialsKey, JSON.stringify({ seen: ids, dismissed: ids }));
  }, [`sb-${ref}-auth-token`, JSON.stringify(data.session), `realtyz-tutorials:v1:${uid}`, TUTORIAL_IDS] as const);
  await installClipLayer(page, [...names], title);
}

/** Copies the clip's recording to tester/clips/out/<name>.webm once the page is closed. */
export async function saveClip(page: Page, info: TestInfo, name: string) {
  const video = page.video();
  await page.close();
  if (!video) return;
  const out = join(import.meta.dirname, 'out');
  mkdirSync(out, { recursive: true });
  copyFileSync(await video.path(), join(out, `${name}.webm`));
  info.annotations.push({ type: 'clip', description: join(out, `${name}.webm`) });
}
