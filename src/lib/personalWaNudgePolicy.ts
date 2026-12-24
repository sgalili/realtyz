// When the inline "connect your personal WhatsApp" promo may show. Pure, so it is unit tested
// (personalWaNudgePolicy.test.ts); the component only feeds it the live facts and the stored memory.
import type { Gendered } from '@/lib/explainerText';

/** Deep link straight into the connect wizard: campaigns, personal WhatsApp, step 1. */
export const PERSONAL_WA_CONNECT_URL = '/campaigns?tab=broadcast&channel=whatsapp&wa=personal';
export const PERSONAL_WA_PRICE_ILS = 59;

export type PersonalWaNudgeStage = 'trial_offer' | 'unpaid' | 'payment_pending' | 'link' | 'connected' | undefined;
export type PersonalWaNudgePlacement = 'home' | 'clients' | 'client-card' | 'properties' | 'import' | 'campaigns' | 'monitoring' | 'tasks';

/** Screens where the need is obvious: they may still show after the user stopped the regular nudges. */
export const STRONG_PLACEMENTS: readonly PersonalWaNudgePlacement[] = ['campaigns', 'monitoring', 'import'];
/** Quiet days after the 1st, 2nd and 3rd dismissal. */
export const NUDGE_GAP_DAYS = [1, 3, 7] as const;
/** After this many dismissals only a strong trigger shows it, and at most once every STRONG_GAP_DAYS. */
export const NUDGE_MAX_DISMISSALS = 3;
export const NUDGE_STRONG_GAP_DAYS = 14;
const DAY = 86_400_000;

export type PersonalWaNudgeMemory = { dismissals: number; lastDismissedAt: number | null; lastVariant: number | null };
export const EMPTY_NUDGE_MEMORY: PersonalWaNudgeMemory = { dismissals: 0, lastDismissedAt: null, lastVariant: null };

export function parseNudgeMemory(raw: string | null | undefined): PersonalWaNudgeMemory {
  try {
    const v = JSON.parse(raw ?? '') as Partial<PersonalWaNudgeMemory>;
    return {
      dismissals: Number.isFinite(v.dismissals) ? Math.max(0, Number(v.dismissals)) : 0,
      lastDismissedAt: Number.isFinite(v.lastDismissedAt) ? Number(v.lastDismissedAt) : null,
      lastVariant: Number.isFinite(v.lastVariant) ? Number(v.lastVariant) : null,
    };
  } catch { return { ...EMPTY_NUDGE_MEMORY }; }
}

/** Which promo a route stands for. The connect wizard itself, chats (full height) and sign in never get one. */
export function nudgePlacementForPath(pathname: string, search: string): PersonalWaNudgePlacement | null {
  const q = new URLSearchParams(search);
  if (pathname === '/dashboard') return 'home';
  if (pathname.startsWith('/lead-crm')) return 'client-card';
  if (pathname === '/clients' || pathname.startsWith('/clients/')) return q.get('view') === 'properties' ? 'properties' : 'clients';
  if (pathname.startsWith('/properties')) return 'properties';
  if (pathname.startsWith('/monitoring')) return 'monitoring';
  if (pathname.startsWith('/command-center')) return 'tasks';
  if (pathname.startsWith('/campaigns')) return q.get('channel') === 'whatsapp' ? null : 'campaigns';
  return null;
}

/** Steps that need full attention: sign in and OTP, and the connect wizard itself. */
export function nudgeFocusBlocked(pathname: string, search: string): boolean {
  const q = new URLSearchParams(search);
  if (pathname.startsWith('/auth') || pathname.startsWith('/reset-password') || pathname.startsWith('/social-connect')) return true;
  if (pathname.startsWith('/profile') && q.get('tab') === 'connections') return true;
  return pathname.startsWith('/campaigns') && q.get('channel') === 'whatsapp' && q.get('wa') !== 'official';
}

export type PersonalWaNudgeInput = {
  stage: PersonalWaNudgeStage;
  placement: PersonalWaNudgePlacement | null;
  memory: PersonalWaNudgeMemory;
  now: number;
  /** The placement already shown in this browser session, if any. */
  sessionPlacement: string | null;
  focusBlocked: boolean;
  /** A broker style account (not a seeker, owner, affiliate or partner view). */
  eligibleRole: boolean;
  demo: boolean;
  superAdmin: boolean;
  /** Super Admin testing switch (?wa-nudge=test): skips the frequency rules. */
  testing: boolean;
  /** Raised by a live moment (for example right after an import), not just by opening a screen. */
  triggered?: boolean;
};

export type PersonalWaNudgeDecision = { show: boolean; reason: 'ok' | 'testing' | 'role' | 'demo' | 'super_admin' | 'focus' | 'stage' | 'placement' | 'session' | 'snoozed' | 'stopped' };

export function personalWaNudgeDecision(i: PersonalWaNudgeInput): PersonalWaNudgeDecision {
  const no = (reason: PersonalWaNudgeDecision['reason']): PersonalWaNudgeDecision => ({ show: false, reason });
  if (i.demo) return no('demo');
  if (!i.eligibleRole) return no('role');
  if (i.superAdmin && !i.testing) return no('super_admin');
  if (!i.placement) return no('placement');
  if (i.focusBlocked) return no('focus');
  // Connected, on an active trial or subscription, or a payment in progress: nothing to sell.
  if (i.stage !== 'trial_offer' && i.stage !== 'unpaid') return no('stage');
  if (i.testing) return { show: true, reason: 'testing' };
  const strong = STRONG_PLACEMENTS.includes(i.placement);
  const { dismissals, lastDismissedAt } = i.memory;
  if (dismissals > 0 && lastDismissedAt !== null) {
    if (dismissals >= NUDGE_MAX_DISMISSALS && !strong) return no('stopped');
    const days = dismissals >= NUDGE_MAX_DISMISSALS ? NUDGE_STRONG_GAP_DAYS : NUDGE_GAP_DAYS[Math.min(dismissals, NUDGE_GAP_DAYS.length) - 1];
    if (i.now - lastDismissedAt < days * DAY) return no('snoozed');
  }
  // Once per session: the same card may stay on its own screen, but no second screen gets one.
  // A live strong moment (an import that just finished) may still speak once more.
  if (i.sessionPlacement && i.sessionPlacement !== i.placement && !(i.triggered && strong)) return no('session');
  return { show: true, reason: 'ok' };
}

export function recordNudgeDismissal(memory: PersonalWaNudgeMemory, now: number): PersonalWaNudgeMemory {
  return { ...memory, dismissals: memory.dismissals + 1, lastDismissedAt: now };
}

/** A different wording than last time, so the card feels fresh. */
export function pickNudgeVariant(count: number, last: number | null, random: number): number {
  if (count <= 1) return 0;
  const pick = Math.floor(Math.min(Math.max(random, 0), 0.999999) * (count - 1));
  return last !== null && last >= 0 && last < count && pick >= last ? pick + 1 : pick;
}

export type NudgeCopy = { title: Gendered; body: Gendered };
const g = (m: string, f: string): Gendered => ({ m, f });

const GENERIC: NudgeCopy[] = [
  { title: 'ריטה מחכה לוואטסאפ שלך', body: 'מחברים את הוואטסאפ האישי שלך בדקה, וריטה עונה ללקוחות, מקשיבה לקבוצות ושולחת קמפיינים מהמספר שלך.' },
  { title: 'הלקוח הבא כבר כותב בקבוצה', body: 'עם הוואטסאפ האישי שלך ריטה מתריעה ברגע שמישהו מחפש בדיוק מה שיש לך, ויכולה גם לפנות אליו בשבילך.' },
  { title: g('לא מפספס אף ליד', 'לא מפספסת אף ליד'), body: 'ריטה עונה לפניות מהמספר שלך, בשמך או בשמה: טיוטה לאישורך, או מענה אוטומטי מלא.' },
  { title: 'קמפיין מהמספר שלך מקבל תשובות', body: 'הודעה לאנשי קשר, לקבוצות ולסטטוס ישר מהוואטסאפ האישי שלך. הודעה שנראית אישית, ולכן עונים לה.' },
];

const BY_PLACEMENT: Record<PersonalWaNudgePlacement, NudgeCopy[]> = {
  home: [{ title: 'ריטה מנהלת לך את המשרד', body: 'מכל שיחה בוואטסאפ ריטה מוציאה סיורים, תזכורות ומטלות, ועונה ללקוחות גם כשאין לך זמן.' }],
  tasks: [{ title: 'המטלות ימלאו את עצמן', body: 'ריטה מוסיפה לבד מטלות מתוך השיחות שלך עם הלקוחות בוואטסאפ האישי. אף מעקב לא נשכח.' }],
  clients: [{ title: 'ריטה יכולה לענות ללקוחות שלך', body: 'עם הוואטסאפ האישי שלך ריטה כותבת ללקוח מהמספר שלך: טיוטה לאישורך, או מענה אוטומטי מלא.' }],
  'client-card': [{ title: 'הלקוח הזה מחכה לתשובה', body: g('חבר את הוואטסאפ האישי שלך, וריטה תענה לו מהמספר שלך, בשמך או בשמה, באישורך או לבד.', 'חברי את הוואטסאפ האישי שלך, וריטה תענה לו מהמספר שלך, בשמך או בשמה, באישורך או לבד.') }],
  properties: [{ title: 'הנכסים מוכנים, עכשיו להפיץ', body: g('שלח אותם לקבוצות, לסטטוס ולאנשי הקשר שלך ישר מהוואטסאפ האישי שלך, עם פרסום חוזר לקבוצות.', 'שלחי אותם לקבוצות, לסטטוס ולאנשי הקשר שלך ישר מהוואטסאפ האישי שלך, עם פרסום חוזר לקבוצות.') }],
  import: [{ title: 'הנכסים בפנים. מי יראה אותם?', body: 'עם הוואטסאפ האישי שלך הנכסים יוצאים לקבוצות ולאנשי הקשר שלך בקצב בטוח, וריטה מטפלת בתשובות.' }],
  campaigns: [{ title: 'הקמפיין הכי חזק יוצא מהמספר שלך', body: 'קמפיין מהוואטסאפ האישי שלך לאנשי קשר, לקבוצות ולסטטוס, בקצב בטוח ששומר על המספר. ריטה מטפלת בתשובות.' }],
  monitoring: [{ title: 'ריטה יכולה להקשיב לקבוצות הוואטסאפ שלך', body: 'כותבים מה מחפשים, וריטה מתריעה על כל מי שמחפש או מציע נכס. ניטור קבוצות וואטסאפ עובד עם הוואטסאפ האישי שלך.' }],
};

/** The wordings for a screen: its own first, then the general ones. */
export const nudgeCopies = (placement: PersonalWaNudgePlacement): NudgeCopy[] => [...BY_PLACEMENT[placement], ...GENERIC];

/** The green call to action and the price line, by stage. */
export function nudgeOffer(stage: PersonalWaNudgeStage, trialDays: number): { cta: string; note: string } {
  if (stage === 'unpaid') return { cta: `להמשך ב ${PERSONAL_WA_PRICE_ILS} ₪ לחודש`, note: `תקופת הניסיון הסתיימה. ממשיכים ב ${PERSONAL_WA_PRICE_ILS} ₪ לחודש.` };
  return { cta: `התחלת ${trialDays} ימי ניסיון בחינם`, note: `${trialDays} ימי ניסיון בחינם, ואחר כך ${PERSONAL_WA_PRICE_ILS} ₪ לחודש.` };
}
