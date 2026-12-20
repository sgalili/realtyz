import { describe, expect, it } from 'vitest';
import {
  EMPTY_NUDGE_MEMORY, NUDGE_MAX_DISMISSALS, nudgeCopies, nudgeFocusBlocked, nudgeOffer, nudgePlacementForPath, parseNudgeMemory,
  personalWaNudgeDecision, pickNudgeVariant, recordNudgeDismissal, type PersonalWaNudgeInput, type PersonalWaNudgePlacement,
} from './personalWaNudgePolicy';
import { personalWaExplainer } from './personalWaExplainer';
import { genderText } from './explainerText';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-20T10:00:00Z');
const base: PersonalWaNudgeInput = {
  stage: 'trial_offer', placement: 'home', memory: EMPTY_NUDGE_MEMORY, now: NOW, sessionPlacement: null,
  focusBlocked: false, eligibleRole: true, demo: false, superAdmin: false, testing: false,
};
const show = (over: Partial<PersonalWaNudgeInput>) => personalWaNudgeDecision({ ...base, ...over });
const dismissed = (n: number, daysAgo: number) => ({ dismissals: n, lastDismissedAt: NOW - daysAgo * DAY, lastVariant: null });

describe('personal WhatsApp nudge policy', () => {
  it('shows only to brokers who can still start a trial or subscribe', () => {
    expect(show({}).show).toBe(true);
    expect(show({ stage: 'unpaid' }).show).toBe(true);
    for (const stage of ['connected', 'link', 'payment_pending', undefined] as const) expect(show({ stage }).reason).toBe('stage');
    expect(show({ eligibleRole: false }).reason).toBe('role');
    expect(show({ demo: true }).reason).toBe('demo');
  });

  it('never during focus steps or on screens without a placement', () => {
    expect(show({ focusBlocked: true }).reason).toBe('focus');
    expect(show({ placement: null }).reason).toBe('placement');
  });

  it('hides from Super Admin unless testing, and testing skips the frequency rules', () => {
    expect(show({ superAdmin: true }).reason).toBe('super_admin');
    expect(show({ superAdmin: true, testing: true, memory: dismissed(9, 0), sessionPlacement: 'campaigns' }).show).toBe(true);
    expect(show({ superAdmin: true, testing: true, stage: 'connected' }).show).toBe(false);
  });

  it('waits 1, 3 and 7 days after the first three dismissals', () => {
    expect(show({ memory: dismissed(1, 0.5) }).reason).toBe('snoozed');
    expect(show({ memory: dismissed(1, 1.1) }).show).toBe(true);
    expect(show({ memory: dismissed(2, 2) }).reason).toBe('snoozed');
    expect(show({ memory: dismissed(2, 3.1) }).show).toBe(true);
  });

  it('stops after the maximum dismissals except on strong triggers, which wait 14 days', () => {
    const many = NUDGE_MAX_DISMISSALS;
    expect(show({ memory: dismissed(many, 100), placement: 'home' }).reason).toBe('stopped');
    expect(show({ memory: dismissed(many, 100), placement: 'campaigns' }).show).toBe(true);
    expect(show({ memory: dismissed(many, 10), placement: 'monitoring' }).reason).toBe('snoozed');
  });

  it('shows on one screen per session, unless a live strong moment asks again', () => {
    expect(show({ sessionPlacement: 'home' }).show).toBe(true);
    expect(show({ sessionPlacement: 'home', placement: 'clients' }).reason).toBe('session');
    expect(show({ sessionPlacement: 'clients', placement: 'campaigns' }).reason).toBe('session');
    expect(show({ sessionPlacement: 'properties', placement: 'import', triggered: true }).show).toBe(true);
    expect(show({ sessionPlacement: 'home', placement: 'import', triggered: true, memory: dismissed(1, 0.1) }).reason).toBe('snoozed');
  });

  it('records dismissals and survives broken storage', () => {
    expect(recordNudgeDismissal(EMPTY_NUDGE_MEMORY, NOW)).toEqual({ dismissals: 1, lastDismissedAt: NOW, lastVariant: null });
    expect(parseNudgeMemory('not json')).toEqual(EMPTY_NUDGE_MEMORY);
    expect(parseNudgeMemory(JSON.stringify({ dismissals: 2, lastDismissedAt: NOW, lastVariant: 3 }))).toEqual({ dismissals: 2, lastDismissedAt: NOW, lastVariant: 3 });
  });

  it('never repeats the last wording', () => {
    for (let r = 0; r < 1; r += 0.05) for (const last of [0, 2, 4]) expect(pickNudgeVariant(5, last, r)).not.toBe(last);
    for (let r = 0; r < 1; r += 0.05) { const v = pickNudgeVariant(5, null, r); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(5); }
    expect(pickNudgeVariant(1, 0, 0.7)).toBe(0);
  });

  it('maps screens to placements and blocks the connect wizard and sign in', () => {
    expect(nudgePlacementForPath('/dashboard', '')).toBe('home');
    expect(nudgePlacementForPath('/clients/all', '?view=properties')).toBe('properties');
    expect(nudgePlacementForPath('/clients/buyers', '')).toBe('clients');
    expect(nudgePlacementForPath('/campaigns', '')).toBe('campaigns');
    expect(nudgePlacementForPath('/campaigns', '?channel=whatsapp&wa=personal')).toBeNull();
    expect(nudgePlacementForPath('/inbox', '')).toBeNull();
    expect(nudgeFocusBlocked('/campaigns', '?tab=broadcast&channel=whatsapp&wa=personal')).toBe(true);
    expect(nudgeFocusBlocked('/auth', '')).toBe(true);
    expect(nudgeFocusBlocked('/campaigns', '?channel=whatsapp&wa=official')).toBe(false);
  });

  it('offers the trial or the monthly price, with copy free of dashes', () => {
    expect(nudgeOffer('trial_offer', 7).cta).toBe('התחלת 7 ימי ניסיון בחינם');
    expect(nudgeOffer('unpaid', 7).cta).toContain('59 ₪');
    const placements: PersonalWaNudgePlacement[] = ['home', 'clients', 'client-card', 'properties', 'import', 'campaigns', 'monitoring', 'tasks'];
    const texts = placements.flatMap(p => nudgeCopies(p)).flatMap(c => [c.title, c.body]).flatMap(t => [genderText(t, 'male'), genderText(t, 'female')]);
    const explainer = personalWaExplainer('trial_offer', 7).slides.flatMap(s => [s.title, s.body, s.action?.label ?? '']).map(t => genderText(t, 'male'));
    for (const t of [...texts, ...explainer]) expect(/[\u2010-\u2015\u05BE]|--/.test(t), t).toBe(false);
    expect(personalWaExplainer('trial_offer', 7).slides.at(-1)?.action?.to).toBe('/campaigns?tab=broadcast&channel=whatsapp&wa=personal');
  });
});
