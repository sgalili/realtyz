/**
 * Where a visitor came from: captured on the first visit (UTM tags, ad click ids, the referring site, the landing page)
 * and saved once on the new account's profile after signup, for the Super Admin users page.
 */
const KEY = 'toraff_first_touch';
const OWN_HOST = /(?:^|\.)(?:toraff|realtyz)\.co\.il$|lovable\.(?:app|dev)$|localhost$/i;

export type SignupSource = {
  utm_source?: string; utm_medium?: string; utm_campaign?: string; utm_content?: string;
  click?: 'facebook' | 'google'; referrer?: string; landing?: string; at: string;
};

const clean = (v: string | null) => (v ? v.trim().slice(0, 120) : undefined);
const meaningful = (s: SignupSource | null) => !!s && !!(s.utm_source || s.click || s.referrer);

export function readSignupSource(): SignupSource | null {
  try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) as SignupSource : null; } catch { return null; }
}

const CLICK_KEY = 'toraff_link_click';

/** The click on our tracked link (/l/<code> or /i/<token>) that brought this visit, waiting for the sign in that claims it. */
export function readPendingLinkClick(): string | null {
  try { return localStorage.getItem(CLICK_KEY); } catch { return null; }
}
export function clearPendingLinkClick() {
  try { localStorage.removeItem(CLICK_KEY); } catch { /* storage blocked */ }
}

/** First touch wins; a plain direct visit is replaced once a tagged or referred visit arrives. */
export function captureSignupSource() {
  try {
    const url = new URL(window.location.href);
    const q = url.searchParams;
    // The latest click is the one the next sign in claims.
    const click = q.get('lc');
    if (click && /^[0-9a-f-]{36}$/i.test(click)) localStorage.setItem(CLICK_KEY, click);
    let referrer: string | undefined;
    try { const host = document.referrer ? new URL(document.referrer).hostname : ''; if (host && !OWN_HOST.test(host)) referrer = host.replace(/^www\./, ''); } catch { /* bad referrer */ }
    const next: SignupSource = {
      utm_source: clean(q.get('utm_source')), utm_medium: clean(q.get('utm_medium')), utm_campaign: clean(q.get('utm_campaign')), utm_content: clean(q.get('utm_content')),
      click: q.has('fbclid') ? 'facebook' : q.has('gclid') || q.has('gbraid') || q.has('wbraid') ? 'google' : undefined,
      referrer, landing: url.pathname.slice(0, 120), at: new Date().toISOString(),
    };
    const current = readSignupSource();
    if (current && (meaningful(current) || !meaningful(next))) return;
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined))));
  } catch { /* storage blocked */ }
}

const SOURCE_NAMES: [RegExp, string][] = [
  [/^(fb|facebook|meta)/i, 'פייסבוק'], [/^(ig|instagram)/i, 'אינסטגרם'], [/^(wa|whatsapp)/i, 'וואטסאפ'], [/google/i, 'גוגל'],
  [/yad2/i, 'יד 2'], [/madlan/i, 'מדלן'], [/linkedin|lnkd/i, 'לינקדאין'], [/tiktok/i, 'טיקטוק'], [/youtube|youtu\.be/i, 'יוטיוב'],
  [/^(t\.co|twitter|x\.com)/i, 'טוויטר'], [/email|mail/i, 'אימייל'], [/^sms$/i, 'SMS'], [/copy_link/i, 'קישור ששותף'], [/bing/i, 'בינג'], [/chatgpt|openai|perplexity|claude/i, 'צ׳אט AI'],
];
const nameOf = (v: string) => SOURCE_NAMES.find(([re]) => re.test(v))?.[1] ?? v;

/** Short Hebrew label, e.g. "פייסבוק · קמפיין סוכנים" or "חיפוש בגוגל". */
export function signupSourceLabel(s: SignupSource | null | undefined): string | null {
  if (!s) return null;
  const campaign = s.utm_campaign ? ` · ${s.utm_campaign}` : '';
  if (s.utm_source) return `${nameOf(s.utm_source)}${s.click || /cpc|paid|ads?$/i.test(s.utm_medium ?? '') ? ' (מודעה)' : ''}${campaign}`;
  if (s.click) return `${s.click === 'facebook' ? 'פייסבוק' : 'גוגל'} (מודעה)`;
  if (s.referrer) return /google|bing/i.test(s.referrer) ? `חיפוש ב${nameOf(s.referrer)}` : nameOf(s.referrer);
  if (s.landing && /^\/(p|property|share|broker)\//i.test(s.landing)) return 'כניסה ישירה מקישור לנכס';
  return 'כניסה ישירה לאתר';
}
