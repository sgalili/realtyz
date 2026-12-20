/**
 * Rita learns from the TORAFF team: questions she escalates (and signs that a person got confused or repeated
 * a question) reach the Super Admin bell as rita_team_question; the answer is saved in rita_team_answers and read
 * by every channel. Everything stored there is generic Q&A: no names, phones, emails, links or workspace data.
 * Pure helpers, importable from the web app too.
 */

const PHONE_RE = /(?:\+?972[\s.-]?|\b0)(?:[\s.-]?\d){8,9}\b|\b\d{9,}\b/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const URL_RE = /https?:\/\/\S+/g;
const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

const GENERIC_WORDS = new Set(['פונה', 'משתמש', 'המשתמש', 'מתווך', 'לקוח']);

/** Removes personal details from a learned question or answer. Known names are replaced by a neutral word. */
export function anonymizeLearnedText(text: string, names: Array<string | null | undefined> = []): string {
  let out = String(text ?? '')
    .replace(EMAIL_RE, 'אימייל')
    .replace(URL_RE, (url) => (/^https?:\/\/(?:www\.)?toraff\.co\.il(?:\/[A-Za-z0-9/_?=&.%-]*)?$/i.test(url) && !/token|code|otp|invite|ref=/i.test(url) ? url : 'קישור'))
    .replace(UUID_RE, '')
    .replace(PHONE_RE, 'מספר טלפון');
  const words = names.flatMap((n) => String(n ?? '').trim().split(/\s+/)).filter((w) => w.length >= 2 && !GENERIC_WORDS.has(w) && /^[\u0590-\u05FFA-Za-z'"׳״]+$/.test(w));
  for (const w of [...new Set(words)].sort((a, b) => b.length - a.length)) {
    out = out.replace(new RegExp(`(^|[^\\u0590-\\u05FFA-Za-z])${w.replace(/[.*+?^${}()|[\]\\'"]/g, '\\$&')}(?=$|[^\\u0590-\\u05FFA-Za-z])`, 'g'), '$1המשתמש');
  }
  return out.replace(/[ \t]{2,}/g, ' ').trim();
}

const norm = (t: string) => String(t ?? '').replace(/[^\u0590-\u05FFA-Za-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

function overlap(a: string, b: string): number {
  const A = new Set(norm(a).split(' ').filter((w) => w.length > 1));
  const B = new Set(norm(b).split(' ').filter((w) => w.length > 1));
  if (!A.size || !B.size) return 0;
  let same = 0;
  for (const w of A) if (B.has(w)) same += 1;
  return same / Math.min(A.size, B.size);
}

const CONFUSED_RE = /(לא\s+הבנתי|לא\s+מבין|לא\s+מבינה|לא\s+מוצא|לא\s+מוצאת|לא\s+רואה|אין\s+לי\s+את\s+זה|אין\s+לי\s+כזה|איפה\s+זה|זה\s+לא\s+עובד|לא\s+עובד\s+לי|לא\s+קיים|שוב\s+אני\s+שואל|כבר\s+שאלתי|אמרתי\s+לך)/u;

/**
 * Returns a generic question for the team when the latest user message shows confusion or repeats an earlier
 * question, otherwise null. Only the user's own turns are read.
 */
export function ritaConfusionQuestion(userTurns: string[], names: Array<string | null | undefined> = []): string | null {
  const turns = userTurns.map((t) => String(t ?? '').trim()).filter(Boolean).slice(-4);
  const last = turns[turns.length - 1];
  if (!last || last.length > 400) return null;
  const earlier = turns.slice(0, -1);
  const repeated = norm(last).length >= 8 && earlier.some((t) => overlap(t, last) >= 0.75);
  const confused = CONFUSED_RE.test(last);
  if (!repeated && !confused) return null;
  const subject = repeated ? last : (earlier[earlier.length - 1] ?? last);
  const clean = anonymizeLearnedText(subject, names).slice(0, 240);
  if (norm(clean).length < 4) return null;
  return `${repeated ? 'שאלה שחזרה על עצמה' : 'משתמש התבלבל'}: ${clean}`;
}

// deno-lint-ignore no-explicit-any
type Client = any;

/** Sends a generic question to every Super Admin bell, at most once per question every 12 hours. */
export async function notifyRitaTeamQuestion(client: Client, input: { question: string; channel: string }): Promise<void> {
  const question = anonymizeLearnedText(input.question).slice(0, 600);
  if (!question) return;
  try {
    const since = new Date(Date.now() - 12 * 3600_000).toISOString();
    const { data: dup } = await client.from('notifications').select('id').eq('event_type', 'rita_team_question').eq('delivery_result->>question', question).gte('created_at', since).limit(1);
    if (dup?.length) return;
    const { data: admins } = await client.from('user_roles').select('user_id').eq('role', 'super_admin');
    const rows = ((admins ?? []) as { user_id: string }[]).map((a) => ({
      user_id: a.user_id, lead_id: null, event_type: 'rita_team_question',
      title: 'ריטה צריכה תשובה מהצוות', body: `❓ ${question}`, deep_link: '/super-admin', channel: 'in_app',
      delivery_result: { question, asker: null, channel: input.channel, lead_id: null, source: 'confusion' },
    }));
    if (rows.length) await client.from('notifications').insert(rows);
  } catch (e) { console.warn('[rita] team question notify failed', (e as Error)?.message); }
}
