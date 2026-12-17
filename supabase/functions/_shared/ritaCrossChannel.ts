// One memory for Rita with the broker: what was said in the app chat, on WhatsApp and on calls,
// loaded into every broker turn so no channel starts from scratch.

type Admin = { from: (table: string) => any };
export type RitaBrokerChannel = 'app' | 'whatsapp' | 'voice';

const APP_ORIGIN = 'https://toraff.co.il';
const clip = (text: unknown, max = 400) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const when = (iso: string) => new Date(iso).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export async function loadRitaCrossChannelBlock(admin: Admin, ownerId: string, channel: RitaBrokerChannel, appThreadId?: string): Promise<string> {
  // In the app, the open conversation arrives with the request; other app conversations are offered as background only.
  const otherThreads = channel === 'app' && appThreadId
    ? await admin.from('ai_drawer_history').select('role, content, created_at').eq('workspace_owner_id', ownerId).neq('thread_id', appThreadId).order('created_at', { ascending: false }).limit(10).then((r: any) => r).catch(() => ({ data: [] }))
    : { data: [] };
  const [app, thread, calls] = await Promise.all([
    admin.from('ai_drawer_history').select('role, content, created_at').eq('workspace_owner_id', ownerId).order('created_at', { ascending: false }).limit(16),
    admin.from('leads').select('id').eq('assigned_to', ownerId).eq('preferences->>owner_assistant_thread', 'true').limit(1).maybeSingle(),
    admin.from('call_records').select('summary, transcript_text, created_at').eq('user_id', ownerId).order('created_at', { ascending: false }).limit(4),
  ]).catch(() => [{ data: [] }, { data: null }, { data: [] }]);
  const whatsapp = thread?.data?.id
    ? await admin.from('messages').select('direction, content, created_at').eq('lead_id', thread.data.id).order('created_at', { ascending: false }).limit(16).then((r: any) => r).catch(() => ({ data: [] }))
    : { data: [] };

  const rows: Array<{ at: string; line: string }> = [];
  for (const m of otherThreads?.data ?? []) rows.push({ at: m.created_at, line: `[שיחה אחרת באפליקציה, רקע בלבד] ${m.role === 'user' ? 'המתווך' : 'ריטה'}: ${clip(m.content, 250)}` });
  if (channel !== 'app') for (const m of app?.data ?? []) rows.push({ at: m.created_at, line: `[צ׳אט באפליקציה] ${m.role === 'user' ? 'המתווך' : 'ריטה'}: ${clip(m.content)}` });
  if (channel !== 'whatsapp') for (const m of whatsapp?.data ?? []) rows.push({ at: m.created_at, line: `[וואטסאפ] ${m.direction === 'inbound' ? 'המתווך' : 'ריטה'}: ${clip(m.content)}` });
  for (const c of calls?.data ?? []) rows.push({ at: c.created_at, line: `[שיחת טלפון] סיכום: ${clip(c.summary || c.transcript_text, 600)}` });
  rows.sort((a, b) => a.at.localeCompare(b.at));

  const linkRule = channel === 'app'
    ? 'כשהמתווך צריך להמשיך בעצמו במסך מסוים, צרפי קישור פנימי בפורמט [שם המסך](/נתיב) והוא יופיע ככפתור שפותח את המסך.'
    : channel === 'whatsapp'
      ? `כשאין לך דרך לבצע בעצמך ונדרשת התערבות של המתווך, שלחי קישור מלא למסך הרלוונטי באפליקציה (${APP_ORIGIN}/נתיב), למשל ${APP_ORIGIN}/lead-crm/<מזהה> או ${APP_ORIGIN}/properties.`
      : 'בשיחה קולית אל תקריאי קישורים: אמרי שתשלחי אותו בוואטסאפ, ובצעי בעצמך כל מה שאפשר.';
  return [
    '[זיכרון משותף של ריטה מול המתווך בכל הערוצים]',
    'זו אותה שיחה מתמשכת, גם אם התחילה בערוץ אחר. אל תשאלי שוב מה שכבר נאמר, והמשיכי מאיפה שהפסקתם.',
    ...(channel === 'app' && appThreadId ? ['המתווך פתח כאן שיחה נפרדת בנושא משלה. התמקדי בה; מידע משיחות אחרות באפליקציה השתמשי בו רק אם הוא באמת נדרש לבקשה הנוכחית.'] : []),
    'בצעי בעצמך כל פעולה שהמתווך מבקש, בכל ערוץ, בעזרת הכלים שלך. רק אם באמת אין דרך לבצע, הפני אותו למסך המתאים.',
    linkRule,
    rows.length ? 'אחרון בכל ערוץ (מהישן לחדש):\n' + rows.slice(-30).map(r => `${when(r.at)} ${r.line}`).join('\n') : 'עדיין אין היסטוריה בערוצים האחרים.',
  ].join('\n');
}
