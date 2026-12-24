import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

/**
 * Super Admin: a written report on the broker invitations in the chosen range, with concrete
 * suggestions for the messages, Rita's brain and every step, aimed at logging in and taking action.
 */
export const inviteFunnelReport = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ from: z.string().datetime().nullable(), to: z.string().datetime().nullable().optional(), label: z.string().max(40) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
    if (roleError || !isAdmin) throw new Error('Forbidden');
    const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
    const { data: funnel, error } = await (context.supabase as any).rpc('super_admin_invite_funnel', data.to ? { _from: data.from, _to: data.to } : { _from: data.from });
    if (error) throw new Error('טעינת המשפך נכשלה');
    const since = data.from ?? new Date(Date.now() - 90 * 86400_000).toISOString();
    const { data: sends } = await admin.from('broker_invitation_sends').select('broker_id').not('message_id', 'is', null).gte('created_at', since).lt('created_at', data.to ?? '9999-12-31T00:00:00Z').order('created_at', { ascending: false }).limit(400);
    const brokers = [...new Set((sends ?? []).map(s => s.broker_id))];
    const [template, sessions, events, calls] = await Promise.all([
      admin.from('broker_invitation_template_texts').select('gender,body'),
      brokers.length ? admin.from('rita_live_sessions').select('id').in('user_id', brokers.slice(0, 300)) : Promise.resolve({ data: [] as { id: string }[] }),
      brokers.length ? admin.from('broker_outreach_events').select('kind').in('broker_id', brokers.slice(0, 300)).gte('created_at', since).limit(5000) : Promise.resolve({ data: [] as { kind: string }[] }),
      brokers.length ? admin.from('call_records').select('duration_seconds,summary,callback_reason').in('user_id', brokers.slice(0, 300)).gte('duration_seconds', 10).limit(30) : Promise.resolve({ data: [] }),
    ]);
    const sessionIds = (sessions.data ?? []).map(s => s.id);
    const { data: msgs } = sessionIds.length
      ? await admin.from('rita_live_messages').select('role,content,created_at').in('session_id', sessionIds.slice(0, 300)).gte('created_at', since).order('created_at', { ascending: false }).limit(160)
      : { data: [] as { role: string; content: string; created_at: string }[] };
    const kinds: Record<string, number> = {};
    for (const e of events.data ?? []) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
    const replies = (msgs ?? []).filter(m => m.role === 'user').slice(0, 80).map(m => `- ${String(m.content).replace(/\s+/g, ' ').slice(0, 200)}`).join('\n');
    const ritaLines = (msgs ?? []).filter(m => m.role === 'assistant').slice(0, 25).map(m => `- ${String(m.content).replace(/\s+/g, ' ').slice(0, 300)}`).join('\n');
    const callLines = ((calls.data ?? []) as { duration_seconds: number | null; summary: string | null; callback_reason: string | null }[]).map(c => `- ${c.duration_seconds} שניות: ${String(c.summary ?? '').slice(0, 300)}${c.callback_reason ? ` (להמשך: ${c.callback_reason})` : ''}`).join('\n');
    const key = process.env['LOVABLE_API_KEY'];
    if (!key) throw new Error('מנוע הדוחות אינו זמין');
    const { createOpenAI } = await import('@ai-sdk/openai');
    const { generateText } = await import('ai');
    const { createLovableAiGatewayRunIdFetch } = await import('./ritaGatewayRunId.server');
    const run = createLovableAiGatewayRunIdFetch();
    const provider = createOpenAI({ baseURL: 'https://ai.gateway.lovable.dev/v1', apiKey: key, headers: { 'Lovable-API-Key': key, 'X-Lovable-AIG-SDK': 'vercel-ai-sdk' }, fetch: run.fetch });
    const result = await generateText({
      model: provider.responses('openai/gpt-6-astra'),
      maxRetries: 0,
      instructions: 'את יועצת צמיחה בכירה של TORAFF, מערכת למתווכי נדל"ן, שמזמינה מתווכים בוואטסאפ דרך ריטה (סוכנת AI). היעד: שהמתווך ייכנס לחשבון ויבצע בו פעולות. כתבי בעברית מלאה, בלי מקפים מחברים ובלי em dash, בפורמט: כותרות קצרות שמתחילות ב-## ואחריהן נקודות שמתחילות ב-"• ". מבנה: ## תמונת מצב (3 נקודות עם המספרים והאחוזים העיקריים), ## איפה נופלים (צווארי הבקבוק לפי סדר חומרה), ## שיפור ההודעות (נוסח מוצע מלא להודעת הפתיחה ולתשובה אחרי "כן"), ## שיפור המוח של ריטה (כללים קונקרטיים לפי התשובות האמיתיות), ## שיפור כל שלב (שליחה, מסירה, קריאה, תשובה, קישור, כניסה, פעולה ראשונה), ## 5 צעדים לשבוע הקרוב (לפי השפעה צפויה). התבססי רק על הנתונים שניתנו, וכשחסר נתון אמרי זאת.',
      prompt: `טווח: ${data.label}\nמשפך (כל מתווך פעם אחת):\n${JSON.stringify(funnel?.[0] ?? {})}\n\nספירת אירועים בתהליך:\n${JSON.stringify(kinds)}\n\nנוסח ההזמנה הנוכחי:\n${(template.data ?? []).map(t => `[${t.gender ?? 'כללי'}] ${t.body}`).join('\n').slice(0, 2500) || 'לא נמצא'}\n\nתשובות אחרונות של מתווכים:\n${replies || 'אין'}\n\nהודעות אחרונות של ריטה:\n${ritaLines || 'אין'}\n\nשיחות טלפון של 10 שניות ומעלה:\n${callLines || 'אין'}`,
    });
    const text = result.text.replace(/\s*[—–]\s*/g, ', ').trim();
    if (!text) throw new Error('הדוח לא נוצר');
    return { text };
  });
