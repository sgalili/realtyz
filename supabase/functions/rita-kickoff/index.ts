// When a client moves from notify only to Rita semi or full auto, Rita looks at where things stand
// (the conversation, open and overdue tasks) and prepares one opening message. Nothing is sent here:
// the message waits in approval_queue as a pending chat reply until the broker approves it in the chat.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'https://esm.sh/zod@3.25.76';
import { adminClient, requireCaller, canSendForWorkspace } from '../_shared/authz.ts';
import { reportDeployed } from '../_shared/deployMark.ts';
reportDeployed('rita-kickoff', '2026-12-18a');

const Input = z.object({ lead_id: z.string().uuid(), mode: z.enum(['semi', 'autopilot']).optional(), identity: z.enum(['self', 'rita']).optional() });
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const DAY = 86_400_000;

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const caller = await requireCaller(req, ['user']);
  if (caller instanceof Response) return caller;
  if (caller.kind !== 'user') return json({ error: 'forbidden' }, 403);
  const parsed = Input.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return json({ error: 'bad request' }, 400);
  const { lead_id, mode = 'semi', identity = 'rita' } = parsed.data;
  const admin = adminClient();

  const { data: lead } = await admin.from('leads').select('id,full_name,gender,city,lead_stage,workspace_owner_id').eq('id', lead_id).maybeSingle();
  if (!lead) return json({ error: 'not found' }, 404);
  const owner = (lead as any).workspace_owner_id as string;
  if (!(await canSendForWorkspace(caller.userId, owner, admin))) return json({ error: 'forbidden' }, 403);

  const [{ data: msgs }, { data: items }, { data: meetings }, { data: me }] = await Promise.all([
    admin.from('messages').select('direction,content,created_at').eq('lead_id', lead_id).order('created_at', { ascending: false }).limit(15),
    admin.from('scheduled_items').select('title,content,scheduled_for,status').eq('metadata->>lead_id', lead_id).not('status', 'in', '(done,completed,cancelled,sent)').order('scheduled_for').limit(10),
    admin.from('meetings').select('title,starts_at,status').eq('lead_id', lead_id).gte('starts_at', new Date().toISOString()).order('starts_at').limit(3),
    admin.from('profiles').select('full_name').eq('id', owner).maybeSingle(),
  ]);
  const history = (msgs ?? []).slice().reverse();
  const last = (msgs ?? [])[0] as { direction: string; created_at: string } | undefined;
  const lastIn = (msgs ?? []).find((m: any) => m.direction === 'inbound') as { created_at: string } | undefined;
  const now = Date.now();
  const tasks = (items ?? []) as { title: string; content: string; scheduled_for: string }[];
  const findings = {
    unanswered: !!last && last.direction === 'inbound',
    silent_days: last ? Math.floor((now - Date.parse(last.created_at)) / DAY) : null,
    open_tasks: tasks.map(t => ({ title: t.title, overdue: Date.parse(t.scheduled_for) < now })),
    next_meeting: (meetings ?? [])[0] ?? null,
    within_24h: !!lastIn && now - Date.parse(lastIn.created_at) < DAY,
  };

  const name = ((lead as any).full_name ?? '').trim().split(/\s+/)[0] || '';
  const sender = identity === 'self' ? (((me as any)?.full_name ?? '').trim().split(/\s+/)[0] || 'המתווך') : 'ריטה';
  const female = (lead as any).gender === 'female';
  const key = Deno.env.get('LOVABLE_API_KEY');
  let text = '';
  if (key) {
    const prompt = `את כותבת הודעת וואטסאפ אחת, קצרה וחמה בעברית, בשם ${sender}${identity === 'rita' ? ' (העוזרת של המתווך)' : ''}, ללקוח ${name || 'הלקוח'} (פנייה ב${female ? 'לשון נקבה' : 'לשון זכר'}, בשם הפרטי בלבד).
המטרה: לחדש את הקשר מהנקודה שבה הוא עומד עכשיו ולהתקדם לצעד הבא. עד 3 משפטים, בלי מקפים, בלי להמציא מחירים, כתובות או פרטים שאינם כאן.
${findings.unanswered ? 'ההודעה האחרונה בשיחה היא של הלקוח ועוד לא קיבלה מענה: עני עליה קודם.' : ''}
${findings.silent_days != null ? `ימים מאז ההודעה האחרונה: ${findings.silent_days}.` : 'אין עדיין שיחה עם הלקוח: זו פנייה ראשונה.'}
משימות פתוחות מול הלקוח: ${tasks.length ? tasks.map(t => `${t.title}${t.content ? ` (${t.content.slice(0, 120)})` : ''}`).join('; ') : 'אין'}.
${findings.next_meeting ? `פגישה קרובה: ${(findings.next_meeting as any).title} ב${(findings.next_meeting as any).starts_at}.` : ''}
השיחה עד עכשיו (מהישן לחדש):
${history.map((m: any) => `${m.direction === 'inbound' ? 'לקוח' : 'אנחנו'}: ${String(m.content ?? '').slice(0, 300)}`).join('\n') || 'אין'}
החזירי רק את נוסח ההודעה.`;
    try {
      const res = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'google/gemini-2.5-flash', messages: [{ role: 'user', content: prompt }] }),
      });
      if (res.ok) text = String((await res.json())?.choices?.[0]?.message?.content ?? '').trim();
    } catch (e) { console.error('[rita-kickoff] ai failed', e); }
  }
  if (!text) text = `היי${name ? ` ${name}` : ''}, כאן ${sender}. רציתי לבדוק איך מתקדמים מכאן ומה הכי נוח לך עכשיו.`;

  // One pending opening message per client: an older one is replaced.
  await admin.from('approval_queue').update({ status: 'rejected', rejected_at: new Date().toISOString(), rejection_reason: 'superseded' })
    .eq('user_id', owner).eq('target_lead_id', lead_id).eq('content_type', 'chat_reply').eq('status', 'pending');
  const { data: draft, error } = await admin.from('approval_queue').insert({
    user_id: owner, content_type: 'chat_reply', platform: 'whatsapp', target_lead_id: lead_id,
    target_label: (lead as any).full_name ?? null, title: `הודעת התנעה ל${(lead as any).full_name ?? 'לקוח'}`,
    proposed_content: text, status: 'pending', created_by_ai: true, requires_human_review: true, confidence_score: 80,
    metadata: { rita_mode: mode, kickoff: true, identity, findings },
  }).select('id').single();
  if (error) return json({ error: error.message }, 500);
  return json({ draft_id: (draft as any).id, text, findings });
});
