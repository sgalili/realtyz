import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RITA_APP_SCREENS, RITA_APP_TASKS, personalWaStateFrom, ritaAppGuideBlock, ritaAppMapBlock, ritaAppMapSpoken, ritaAccountContextLine } from '../../supabase/functions/_shared/ritaAppMap';
import { anonymizeLearnedText, ritaConfusionQuestion } from '../../supabase/functions/_shared/ritaLearning';
import { BROKER_NAV_PATHS } from './brokerNavigation';
import { BROKER_HOME } from './brokerHome';

const routeTree = readFileSync(resolve(__dirname, '../routeTree.gen.ts'), 'utf8');
const sidebar = readFileSync(resolve(__dirname, '../components/AppSidebar.tsx'), 'utf8');
const routeExists = (path: string) => routeTree.includes(`'${path}': typeof`);
const DASHES = /[\u2010-\u2015\u05BE]|--/;

describe('Rita app map', () => {
  it('points only at routes that still exist', () => {
    for (const s of RITA_APP_SCREENS) {
      expect(routeExists(s.route), `${s.name} → ${s.route}`).toBe(true);
      expect(s.link.split('?')[0], s.name).toBe(s.route);
    }
  });

  it('covers every broker side menu destination and the broker home', () => {
    const routes = new Set(RITA_APP_SCREENS.map(s => s.route));
    for (const path of BROKER_NAV_PATHS.filter(p => p !== '/my-ads')) expect(routes.has(path), path).toBe(true);
    expect(RITA_APP_SCREENS.find(s => s.key === 'properties')?.link).toBe(BROKER_HOME);
  });

  it('uses the side menu names exactly as the UI shows them', () => {
    for (const name of ['מטלות', 'לקוחות', 'חתימות דיגיטליות', 'צ׳אטים', 'קמפיינים', 'הזמן חברים', 'הגדרות', 'הדרכה']) expect(sidebar.includes(name), name).toBe(true);
  });

  it('every task links to a known screen with one to three steps', () => {
    for (const t of RITA_APP_TASKS) {
      expect(RITA_APP_SCREENS.some(s => s.key === t.screen), t.key).toBe(true);
      expect(t.steps.length).toBeGreaterThanOrEqual(1);
      expect(t.steps.length).toBeLessThanOrEqual(3);
      if (t.link) expect(routeExists(t.link.split('?')[0]), t.link).toBe(true);
    }
  });

  it('has no dashes or maqaf in user facing text and never asks for screenshots', () => {
    const text = [ritaAppGuideBlock({ superAdmin: true }), ritaAppMapSpoken(), ritaAccountContextLine({ roles: ['broker'], importedListings: 3, invited: true })].join('\n').replace(/https:\/\/\S+/g, '');
    expect(DASHES.test(text)).toBe(false);
    expect(ritaAppGuideBlock()).toContain('לעולם אל תבקשי צילום מסך');
  });

  it('shows Super Admin screens only to a Super Admin', () => {
    expect(ritaAppMapBlock()).not.toContain('/super-admin');
    expect(ritaAppMapBlock({ superAdmin: true })).toContain('https://toraff.co.il/super-admin');
  });

  it('suggests the right next step from the account context', () => {
    expect(ritaAccountContextLine({ roles: ['broker'], invited: true, firstLoginAt: null, importedListings: 12 })).toContain('כניסה בקישור הכניסה');
    expect(ritaAccountContextLine({ roles: ['broker'], invited: true, firstLoginAt: '2026-12-20', importedListings: 12 })).toContain('wa=personal');
  });

  it('offers personal WhatsApp only to a broker who has not connected, once and briefly', () => {
    const offer = ritaAccountContextLine({ roles: ['broker'], importedListings: 3, personalWa: 'trial_offer', personalWaTrialDays: 7 });
    expect(offer).toContain('7 ימי ניסיון בחינם ואחר כך 59 ₪ לחודש');
    expect(offer).toContain('wa=personal');
    expect(ritaAccountContextLine({ roles: ['broker'], personalWa: 'unpaid' })).toContain('59 ₪ לחודש');
    expect(ritaAccountContextLine({ roles: ['broker'], importedListings: 3, personalWa: 'connected' })).not.toContain('ניסיון');
    expect(ritaAccountContextLine({ roles: ['broker'], superAdmin: true, personalWa: 'trial_offer' })).not.toContain('59');
    expect(ritaAppGuideBlock()).toContain('פעם אחת בשיחה');
    for (const wa of ['trial_offer', 'unpaid', 'entitled', 'connected'] as const) expect(DASHES.test(ritaAccountContextLine({ roles: ['broker'], personalWa: wa }).replace(/https:\/\/\S+/g, ''))).toBe(false);
  });

  it('reads the personal WhatsApp state like the setup screen', () => {
    const now = Date.parse('2026-12-20T10:00:00Z');
    expect(personalWaStateFrom({ connected: true, paid: false, trial: null }, now)).toBe('connected');
    expect(personalWaStateFrom({ connected: false, paid: false, trial: null }, now)).toBe('trial_offer');
    expect(personalWaStateFrom({ connected: false, paid: false, trial: { status: 'active', activated_at: '2026-12-18', expires_at: '2026-12-25' } }, now)).toBe('entitled');
    expect(personalWaStateFrom({ connected: false, paid: false, trial: { status: 'active', activated_at: '2026-12-01', expires_at: '2026-12-08' } }, now)).toBe('unpaid');
    expect(personalWaStateFrom({ connected: false, paid: true, trial: { status: 'expired' } }, now)).toBe('entitled');
  });
});

describe('Rita learning', () => {
  it('stores generic Q&A without names, phones or emails', () => {
    const out = anonymizeLearnedText('דני כהן שאל, 054-1234567 או dani@x.co, איך מחברים וואטסאפ', ['דני כהן']);
    expect(out).not.toMatch(/דני|כהן|054|dani@/);
    expect(out).toContain('איך מחברים וואטסאפ');
    expect(anonymizeLearnedText('ראו https://toraff.co.il/wallet')).toContain('https://toraff.co.il/wallet');
  });

  it('flags confusion and repeated questions only', () => {
    expect(ritaConfusionQuestion(['איך אני מתחיל לעבוד עם המערכת?', 'איך אני מתחיל לעבוד עם המערכת'])).toMatch(/^שאלה שחזרה על עצמה/);
    expect(ritaConfusionQuestion(['איפה הנכסים שלי?', 'לא מוצא את זה'])).toBe('משתמש התבלבל: איפה הנכסים שלי?');
    expect(ritaConfusionQuestion(['שלום', 'תודה רבה'])).toBeNull();
  });
});
