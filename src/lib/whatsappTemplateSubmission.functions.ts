import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

export const submitBrokerWhatsAppTemplate = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ workspace: z.string().uuid(), body: z.string().trim().min(30).max(1024) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: owner, error: ownerError } = await context.supabase.rpc('current_workspace_owner');
    const { data: allowed, error: accessError } = await context.supabase.rpc('ws_current_access', { _ws: data.workspace });
    if (ownerError || accessError || !allowed || owner !== data.workspace || data.workspace !== context.userId) throw new Error('יצירת תבנית זמינה בחשבון הפעיל שלך בלבד');
    // The broker's custom body is literal; it cannot add unsupported Meta variables.
    if (/\{\{/.test(data.body)) throw new Error('בתבנית חדשה יש להזין טקסט מלא ללא משתנים');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: own, error } = await supabaseAdmin.from('wa_providers').select('config').eq('user_id', owner).eq('provider_name', 'WBA').maybeSingle();
    if (error) throw new Error('בדיקת חיבור Meta נכשלה');
    const cfg = own?.config && typeof own.config === 'object' && !Array.isArray(own.config) ? own.config : {};
    const wabaId = String(cfg['waba_id'] || process.env['META_WABA_ID'] || '');
    const token = String(cfg['access_token'] || process.env['META_WA_ACCESS_TOKEN'] || process.env['META_WHATSAPP_TOKEN'] || '');
    if (!/^\d+$/.test(wabaId) || !token) throw new Error('חיבור Meta אינו זמין ליצירת תבנית כרגע');
    const name = `toraff_campaign_${context.userId.replaceAll('-', '')}_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const response = await fetch(`https://graph.facebook.com/v25.0/${wabaId}/message_templates`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ name, language: 'he', category: 'MARKETING', components: [{ type: 'BODY', text: data.body }] }), signal: AbortSignal.timeout(15000) });
    if (!response.ok) { const detail = await response.text(); console.error('Meta template submission failed', response.status, detail); throw new Error(`Meta דחתה את הבקשה (${response.status}): ${detail}`); }
    const result = await response.json() as { status?: string; id?: string };
    if (!result.id) throw new Error('Meta לא אישרה קבלת בקשת התבנית');
    const status = result.status === 'APPROVED' ? 'APPROVED' : 'PENDING';
    const { error: saveError } = await supabaseAdmin.from('wa_message_templates').insert({ owner_user_id: owner, name, language: 'he', body_text: data.body, status, category: 'MARKETING', variable_count: 0, has_header_variable: false });
    if (saveError) throw new Error('Meta קיבלה את התבנית, אך שמירתה נכשלה. יש לרענן תבניות לפני בקשה נוספת');
    return { name, status };
  });