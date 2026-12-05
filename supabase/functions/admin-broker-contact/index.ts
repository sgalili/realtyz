// admin-broker-contact
// Super Admin-only queue of silently imported accounts awaiting a first invitation.
// Saving a valid mobile completes the account so the existing invitation flows can be used. Never sends anything.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { adminClient, requireCaller, isSuperAdmin } from '../_shared/authz.ts';
import { shortInvitationLink, pendingFirstInvitation, publicSiteOrigin } from '../_shared/importInvitationPolicy.ts';
import { readAllRows } from '../_shared/readAllRows.ts';
import { scannerGreen } from '../_shared/brokerScannerRuntime.ts';
import { brokerInvitationPhone } from '../_shared/brokerInvitationTemplate.ts';
import { contactReadPool } from '../_shared/contactReadPool.ts';

const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('list'), scope: z.enum(['pending','sent']).optional() }),
  z.object({ action: z.literal('queue_list') }),
  z.object({ action: z.literal('queue_add'), channel: z.enum(['whatsapp','email']), broker_ids: z.array(z.string().uuid()).min(1).max(200) }),
  z.object({ action: z.literal('queue_mark'), id: z.string().uuid(), status: z.enum(['sending','sent','failed','skipped']), error: z.string().max(300).optional() }),
  z.object({ action: z.literal('return_to_pending'), user_id: z.string().uuid() }),
  z.object({ action: z.literal('history') }),
  z.object({ action: z.literal('wa_avatars'), limit: z.number().int().min(1).max(40).optional() }),
  z.object({ action: z.literal('followups') }),
  z.object({ action: z.literal('imports') }),
  z.object({ action: z.literal('delete_import'), record_id: z.string().min(1).max(120).regex(/^(?:(?:batch|dev|onb):)?[0-9a-f-]{36}(?::[dbp]\d+)?$/i) }),
  z.object({ action: z.literal('save'), user_id: z.string().uuid(), phone: z.string().trim().max(20).optional(), email: z.string().trim().max(254).optional(), gender: z.enum(['male','female']).optional(), office_name: z.string().trim().min(2).max(120).optional() }),
]);
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const normalizePhone = (v: string) => { const d = v.replace(/\D/g, ''); return /^05\d{8}$/.test(d) ? `972${d.slice(1)}` : /^9725\d{8}$/.test(d) ? d : null; };
const realEmail = (e?: string | null) => !!e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !e.endsWith('.invalid');

const handleRequest = async (req: Request, signal?: AbortSignal): Promise<Response> => {
  const readStarted = Date.now();
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const caller = await requireCaller(req, ['user']); if (caller instanceof Response) return caller;
  const admin = adminClient();
  if (caller.kind !== 'user' || !await isSuperAdmin(caller.userId, admin)) return json({ error: 'forbidden' }, 403);
  const parsed = schema.safeParse(await req.json().catch(() => null)); if (!parsed.success) return json({ error: 'invalid_input' }, 400);
  const input = parsed.data;

  // Read-only WhatsApp profile photos for brokers whose personal WhatsApp number is saved.
  // Copies the photo into public storage (provider links expire) and never overwrites an existing avatar.
  if (input.action === 'wa_avatars') {
    const { data: contacts, error } = await admin.from('broker_whatsapp_contacts').select('broker_id,whatsapp_phone').not('whatsapp_phone', 'is', null).limit(2000);
    if (error) return json({ error: 'קריאת המספרים נכשלה' }, 500);
    const ids = [...new Set((contacts ?? []).map(c => c.broker_id))];
    const missing: string[] = [];
    for (let i = 0; i < ids.length; i += 150) {
      const { data } = await admin.from('profiles').select('id').in('id', ids.slice(i, i + 150)).is('avatar_url', null);
      missing.push(...(data ?? []).map(r => r.id));
    }
    const { data: attempted } = await admin.from('broker_wa_avatar_attempts').select('broker_id').in('broker_id', missing.length ? missing : ['00000000-0000-0000-0000-000000000000']);
    const tried = new Set((attempted ?? []).map(r => r.broker_id));
    const todo = missing.filter(id => !tried.has(id)).slice(0, input.limit ?? 20);
    let updated = 0, none = 0, failed = 0;
    await Promise.race([Promise.all(todo.map(async id => {
      const phone = (contacts ?? []).find(c => c.broker_id === id)?.whatsapp_phone?.replace(/\D/g, '');
      if (!phone) return;
      try {
        // A hung provider call must never hold the request open past the gateway idle limit.
        const res = await Promise.race([scannerGreen('getAvatar', { chatId: `${phone}@c.us` }), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('avatar_timeout')), 15000))]);
        const url = typeof res?.urlAvatar === 'string' && /^https:\/\//.test(res.urlAvatar) ? res.urlAvatar : null;
        if (!url) { none++; await admin.from('broker_wa_avatar_attempts').upsert({ broker_id: id, outcome: 'none' }); return; }
        const img = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'follow' });
        const type = img.headers.get('content-type') ?? '';
        const size = Number(img.headers.get('content-length') ?? 0);
        if (!img.ok || !type.startsWith('image/') || size > 3_000_000) throw new Error('bad_image');
        const bytes = new Uint8Array(await img.arrayBuffer());
        if (bytes.byteLength > 3_000_000) throw new Error('too_large');
        const path = `wa-avatars/${id}-${Date.now()}.jpg`;
        const up = await admin.storage.from('media-library').upload(path, bytes, { contentType: type, upsert: true });
        if (up.error) throw up.error;
        const publicUrl = admin.storage.from('media-library').getPublicUrl(path).data.publicUrl;
        const { data: saved } = await admin.from('profiles').update({ avatar_url: publicUrl }).eq('id', id).is('avatar_url', null).select('id');
        if (saved?.length) updated++;
        await admin.from('broker_wa_avatar_attempts').upsert({ broker_id: id, outcome: 'saved' });
      } catch (e) {
        failed++;
        console.error('wa_avatar_failed', id, e instanceof Error ? e.message : 'unknown');
      }
    })), new Promise(resolve => setTimeout(resolve, 40000))]);
    return json({ ok: true, updated, none, failed, remaining: Math.max(0, missing.length - tried.size - updated - none) });
  }

  if (input.action === 'followups') {
    const { data: rows, error } = await admin.from('import_invitation_followups').select('user_id,channel,due_at,status,message').eq('status', 'pending').order('due_at');
    if (error) return json({ error: 'קריאת התזכורות נכשלה' }, 500);
    const items = [];
    const { data: platform } = await admin.rpc('get_public_platform_settings');
    for (const row of rows ?? []) {
      const [{ data: onboarding }, { data: auth }, { data: profile }] = await Promise.all([
        admin.from('admin_broker_onboarding').select('first_login_at,invitation_clicked_at,email_consent_at,email_unsubscribed_at,invitation_link_token,imported_license_number').eq('user_id', row.user_id).maybeSingle(),
        admin.auth.admin.getUserById(row.user_id),
        admin.from('profiles').select('full_name').eq('id', row.user_id).maybeSingle(),
      ]);
      const fastBrokerFollowup = row.channel === 'whatsapp' && platform?.platform_mode === 'brokers_only' && Boolean(onboarding?.imported_license_number);
      if (!onboarding || onboarding.first_login_at || (!fastBrokerFollowup && onboarding.invitation_clicked_at) || auth?.user?.last_sign_in_at || (row.channel === 'email' && (!onboarding.email_consent_at || onboarding.email_unsubscribed_at))) {
        await admin.from('import_invitation_followups').update({ status: 'cancelled' }).eq('user_id', row.user_id);
      } else items.push({ ...row, message: `${row.message}\n${shortInvitationLink(publicSiteOrigin(), onboarding.invitation_link_token)}`, full_name: profile?.full_name ?? '' });
    }
    return json({ items });
  }

  if (input.action === 'delete_import') {
    // The history aggregates operational records; never delete the queue, inventory or account behind a log row.
    const { error } = await admin.from('import_history_deleted_records').upsert({ record_key: input.record_id, deleted_by: caller.userId }, { onConflict: 'record_key', ignoreDuplicates: true });
    if (error) return json({ error: 'מחיקת הרשומה נכשלה' }, 500);
    return json({ ok: true });
  }

  if (input.action === 'history') {
    // Every invitation sent from the hub: official WhatsApp sends plus recorded email invitations.
    const historyReads = await Promise.all([
      admin.from('broker_invitation_sends').select('broker_id,status,created_at,template_name').order('created_at', { ascending: false }).limit(300),
      admin.from('admin_broker_onboarding').select('user_id,email_invited_at,email_message_id').not('email_invited_at', 'is', null).order('email_invited_at', { ascending: false }).limit(300),
      admin.from('broker_invitation_emails').select('broker_id,to_email,subject,body_text,links,is_demo,status,error,created_at,message_id').order('created_at', { ascending: false }).limit(300),
    ]);
    if(historyReads.some(result=>result.error))return json({error:'לא ניתן לקרוא את היסטוריית השליחות כרגע'},503);
    const [{data:wa},{data:em},{data:logs}]=historyReads;
    const logged = new Set((logs ?? []).map(l => l.message_id).filter(Boolean));
    const items = [
      ...(wa ?? []).map(r => ({ user_id: r.broker_id, channel: 'whatsapp', status: r.status, sent_at: r.created_at, content: { template: r.template_name } })),
      ...(logs ?? []).map(l => ({ user_id: l.broker_id, channel: 'email', status: l.status, sent_at: l.created_at, content: { to: l.to_email, subject: l.subject, body: l.body_text, links: l.links, demo: l.is_demo, error: l.error } })),
      ...(em ?? []).filter(r => !r.email_message_id || !logged.has(r.email_message_id)).map(r => ({ user_id: r.user_id, channel: 'email', status: r.email_message_id ? 'sent' : 'pending', sent_at: r.email_invited_at })),
    ].sort((a, b) => String(b.sent_at).localeCompare(String(a.sent_at))).slice(0, 300);
    const ids = [...new Set(items.map(i => i.user_id))];
    if (!ids.length) return json({ items: [] });
    const inIds = async (make: (part: string[]) => PromiseLike<{ data: any[] | null; error: any }>) => {
      const data: any[] = [];
      for (let i = 0; i < ids.length; i += 150) { const r = await make(ids.slice(i, i + 150)); if (r.error) return { data: null, error: r.error }; data.push(...(r.data ?? [])); }
      return { data, error: null };
    };
    const identityReads = await Promise.all([
      inIds(p => admin.from('profiles').select('id,full_name,avatar_url,phone').in('id', p)),
      inIds(p => admin.from('white_label_settings').select('user_id,agency_name,logo_url').in('user_id', p)),
      inIds(p => admin.from('user_roles').select('user_id,role').in('user_id', p).in('role', ['developer', 'marketing_company'])),
    ]);
    if(identityReads.some(result=>result.error))return json({error:'לא ניתן לקרוא את פרטי השליחות כרגע'},503);
    const [{data:profiles},{data:offices},{data:roles}]=identityReads;
    const { data: histDevs,error:logoError } = await inIds(p => admin.from('developers').select('workspace_owner_id,logo_url').in('workspace_owner_id', p));
    if(logoError)return json({error:'לא ניתן לקרוא את פרטי השליחות כרגע'},503);
    const kindOf = (id: string) => (roles ?? []).some(r => r.user_id === id && r.role === 'marketing_company') ? 'marketing_company' : (roles ?? []).some(r => r.user_id === id && r.role === 'developer') ? 'developer' : 'broker';
    return json({ items: items.map(i => { const p = profiles?.find(x => x.id === i.user_id); const o = offices?.find(x => x.user_id === i.user_id);
      return { ...i, recipient_kind: kindOf(i.user_id), full_name: p?.full_name ?? '', avatar_url: (p as any)?.avatar_url ?? null, phone: (p as any)?.phone ?? null, developer_logo_url: histDevs?.find(d => d.workspace_owner_id === i.user_id)?.logo_url ?? o?.logo_url ?? null, office_name: o?.agency_name ?? null, office_logo_url: o?.logo_url ?? null }; }) });
  }

  if (input.action === 'imports') {
    // Full import history across all time: every queued job item, legacy developer jobs and any imported entity not covered by a job.
    const all = async (make: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: unknown }>) => {
      const out: any[] = [];
      for (let from = 0; ; from += 1000) { const { data, error } = await make(from, from + 999); if (error) throw error; out.push(...(data ?? [])); if ((data?.length ?? 0) < 1000) break; }
      return out;
    };
    const chunked = async (ids: string[], make: (part: string[]) => PromiseLike<{ data: any[] | null; error: unknown }>) => {
      const out: any[] = []; for (let i = 0; i < ids.length; i += 200) { const { data, error } = await make(ids.slice(i, i + 200)); if (error) throw error; out.push(...(data ?? [])); } return out;
    };
    const [queueJobs, devJobs, onboard, allDevs, batchLogs, deletedRecords] = await Promise.all([
      all((f, t) => admin.from('broker_import_jobs').select('id,status,error,checkpoint,created_at,updated_at').order('created_at', { ascending: false }).range(f, t)),
      all((f, t) => admin.from('developer_import_jobs').select('id,status,error,source_url,developer_id,company,completed_at,updated_at,created_at').order('created_at', { ascending: false }).range(f, t)),
      all((f, t) => admin.from('admin_broker_onboarding').select('user_id,created_at,import_source,yad2_total_listings').eq('import_source', 'bright_data').order('created_at', { ascending: false }).range(f, t)),
      all((f, t) => admin.from('developers').select('id,company_name,logo_url,source_url,workspace_owner_id,created_at').not('source_url', 'is', null).range(f, t)),
      all((f, t) => admin.from('audit_logs').select('id,target_id,details,created_at').eq('action', 'super_admin.broker_batch_import').order('created_at', { ascending: false }).range(f, t)),
      all((f, t) => admin.from('import_history_deleted_records').select('record_key').order('record_key').range(f, t)),
    ]);
    type Raw = { id: string; kind: 'developer' | 'broker'; ref: string | null; name: string | null; source_url: string | null; at: string; status: string; error: string | null };
    const raw: Raw[] = [];
    for (const j of queueJobs) {
      const c = (j.checkpoint ?? {}) as Record<string, any>;
      const devs = Array.isArray(c.developerResults) ? c.developerResults : [];
      devs.forEach((r: any, i: number) => raw.push({ id: `${j.id}:d${i}`, kind: 'developer', ref: r.developer_id ?? null, name: r.company_name ?? null, source_url: r.source_url ?? null, at: j.updated_at, status: r.status === 'failed' ? 'failed' : 'completed', error: r.error ?? null }));
      (Array.isArray(c.brokerResults) ? c.brokerResults : []).forEach((r: any, i: number) => raw.push({ id: `${j.id}:b${i}`, kind: 'broker', ref: r.broker_id ?? null, name: r.full_name ?? null, source_url: r.source_url ?? null, at: j.updated_at, status: 'completed', error: null }));
      const urls: string[] = Array.isArray(c.developerUrls) ? c.developerUrls : [];
      urls.slice(devs.length).forEach((u, i) => raw.push({ id: `${j.id}:p${i}`, kind: 'developer', ref: c.developerWork?.url === u ? c.developerWork?.developerId ?? null : null, name: c.developerWork?.url === u ? c.developerWork?.developer?.company_name ?? null : null, source_url: u, at: j.updated_at, status: j.status === 'completed' ? 'completed' : j.status, error: j.error ?? null }));
    }
    for (const j of devJobs) { const c = (j.company ?? {}) as Record<string, unknown>; raw.push({ id: j.id, kind: 'developer', ref: j.developer_id, name: String(c.name ?? c.company_name ?? '') || null, source_url: j.source_url, at: j.completed_at ?? j.updated_at ?? j.created_at, status: j.status, error: j.error ?? null }); }
    for (const a of batchLogs) if (a.target_id) { const d = (a.details ?? {}) as Record<string, any>; raw.push({ id: `batch:${a.id}`, kind: 'broker', ref: a.target_id, name: null, source_url: d.first_url ?? null, at: a.created_at, status: Number(d.imported ?? 0) > 0 || !d.total ? 'completed' : 'failed', error: Number(d.imported ?? 0) < Number(d.total ?? 0) ? `${d.total - d.imported} מודעות לא יובאו` : null }); }
    const seen = new Set(raw.filter(r => r.ref).map(r => r.ref));
    const seenUrls = new Set(raw.filter(r => r.kind === 'developer' && r.source_url).map(r => r.source_url));
    for (const d of allDevs) if (!seen.has(d.id) && !seenUrls.has(d.source_url)) raw.push({ id: `dev:${d.id}`, kind: 'developer', ref: d.id, name: d.company_name, source_url: d.source_url, at: d.created_at, status: 'completed', error: null });
    for (const o of onboard) if (!seen.has(o.user_id)) raw.push({ id: `onb:${o.user_id}`, kind: 'broker', ref: o.user_id, name: null, source_url: null, at: o.created_at, status: 'completed', error: null });
    const devIds = [...new Set(raw.flatMap(r => r.kind === 'developer' && r.ref ? [r.ref] : []))];
    const bIds = [...new Set(raw.flatMap(r => r.kind === 'broker' && r.ref ? [r.ref] : []))];
    const [devs, projects, profiles, offices, listings] = await Promise.all([
      chunked(devIds, p => admin.from('developers').select('id,company_name,logo_url,workspace_owner_id,owner_user_id,yad2_total_projects').in('id', p)),
      chunked(devIds, p => readAllRows((from, to) => admin.from('developer_projects').select('developer_id').in('developer_id', p).order('id').range(from, to)).then(data => ({ data, error: null }))),
      chunked(bIds, p => admin.from('profiles').select('id,full_name,avatar_url').in('id', p)),
      chunked(bIds, p => admin.from('white_label_settings').select('user_id,agency_name,logo_url').in('user_id', p)),
      chunked(bIds, p => readAllRows((from, to) => admin.from('listings').select('workspace_owner_id,source_url').in('workspace_owner_id', p).order('id').range(from, to)).then(data => ({ data, error: null }))),
    ]);
    const developerOwners = [...new Set(devs.flatMap(d => d.workspace_owner_id ? [d.workspace_owner_id] : []))];
    const devProfiles = await chunked(developerOwners, p => admin.from('profiles').select('id,full_name,avatar_url').in('id', p));
    // Index once: per-row linear scans over every listing exceeded the CPU limit.
    const devById = new Map(devs.map(d => [d.id, d]));
    const devProfileById = new Map(devProfiles.map(p => [p.id, p]));
    const projectCount = new Map<string, number>();
    for (const project of projects) projectCount.set(project.developer_id, (projectCount.get(project.developer_id) ?? 0) + 1);
    const profileById = new Map(profiles.map(p => [p.id, p]));
    const officeById = new Map(offices.map(o => [o.user_id, o]));
    const listingStats = new Map<string, { count: number; yad2: string | null; first: string | null }>();
    for (const x of listings) {
      const st = listingStats.get(x.workspace_owner_id) ?? { count: 0, yad2: null, first: null };
      st.count++;
      if (!st.yad2 && x.source_url && String(x.source_url).includes('yad2.co.il')) st.yad2 = x.source_url;
      listingStats.set(x.workspace_owner_id, st);
    }
    const yad2TotalBy = new Map<string, number>(onboard.filter((o: any) => Number.isFinite(Number(o.yad2_total_listings)) && o.yad2_total_listings !== null).map((o: any) => [o.user_id, Number(o.yad2_total_listings)]));
    const deleted = new Set(deletedRecords.map(r => r.record_key));
    const items = raw.filter(r => !deleted.has(r.id)).map(r => {
      if (r.kind === 'developer') { const d = devById.get(r.ref);
        const p = d?.workspace_owner_id ? devProfileById.get(d.workspace_owner_id) : undefined;
        return { yad2_total: d?.yad2_total_projects ?? null, id: r.id, kind: r.kind, status: r.status, error: r.error, name: p?.full_name || d?.company_name || r.name || '', workspace_owner_id: d?.workspace_owner_id ?? null, public_user_id: d?.owner_user_id ?? d?.workspace_owner_id ?? null, avatar_url: p?.avatar_url ?? null, agency_name: d?.company_name ?? r.name ?? null, logo_url: d?.logo_url ?? null, agency_imported: !!d?.company_name, projects: projectCount.get(r.ref) ?? 0, source_url: r.source_url, imported_at: r.at }; }
      const p = profileById.get(r.ref); const o = officeById.get(r.ref); const st = listingStats.get(r.ref);
      return { id: r.id, kind: r.kind, status: r.status, error: r.error, name: p?.full_name ?? r.name ?? '', workspace_owner_id: p?.id ?? null, public_user_id: p?.id ?? null, avatar_url: p?.avatar_url ?? null, logo_url: o?.logo_url ?? null, agency_imported: !!o?.agency_name, agency_name: o?.agency_name ?? null, projects: st?.count ?? 0, yad2_total: yad2TotalBy.get(r.ref) ?? null, source_url: r.source_url ?? st?.yad2 ?? null, imported_at: r.at };
    }).sort((a, b) => String(b.imported_at).localeCompare(String(a.imported_at)));
    // Hide nameless rows (deleted/never-created entities) and keep one latest row per imported account.
    const shown = new Set<string>();
    const withAccount = new Set(items.filter(i => i.workspace_owner_id).map(i => `${i.kind}:${String(i.name).trim()}`));
    const unique = items.filter(i => {
      if (!String(i.name ?? '').trim()) return false;
      if (!i.workspace_owner_id && withAccount.has(`${i.kind}:${String(i.name).trim()}`)) return false;
      const key = i.workspace_owner_id ? `${i.kind}:${i.workspace_owner_id}` : `id:${i.id}`;
      if (shown.has(key)) return false;
      shown.add(key); return true;
    });
    return json({ items: unique });
  }

  if (input.action === 'queue_list') {
    const items = await readAllRows<any>((from, to) => admin.from('broker_invite_queue').select('id,broker_id,channel,batch_id,status,error,created_at,updated_at').order('created_at', { ascending: true }).range(from, to)).catch(() => null);
    if (!items) return json({ error: 'קריאת התור נכשלה' }, 503);
    return json({ items });
  }
  if (input.action === 'queue_mark') {
    const { error } = await admin.from('broker_invite_queue').update({ status: input.status, error: input.error ?? null, updated_at: new Date().toISOString() }).eq('id', input.id).neq('status', 'returned');
    return error ? json({ error: 'עדכון התור נכשל' }, 500) : json({ ok: true });
  }
  if (input.action === 'queue_add') {
    // Server re-checks every rule: still waiting, never signed in, not already queued, property count and a saved contact.
    const ids = input.broker_ids;
    const [{ data: onb, error: oe }, { data: active, error: ae }, { data: inv, error: ie }] = await Promise.all([
      admin.from('admin_broker_onboarding').select('user_id,first_invitation_at,first_login_at,email_invited_at,email_consent_at,email_unsubscribed_at,invitation_message_id').in('user_id', ids).not('import_source', 'is', null),
      admin.from('broker_invite_queue').select('broker_id').in('broker_id', ids).eq('channel', input.channel).neq('status', 'returned'),
      admin.rpc('imported_account_inventory_counts', { owner_ids: ids }),
    ]);
    if (oe || ae || ie) return json({ error: 'בדיקת הזכאות נכשלה' }, 503);
    const taken = new Set((active ?? []).map(r => r.broker_id));
    const drafts = new Map(((inv ?? []) as any[]).map(r => [r.user_id, Number(r.drafts ?? 0)]));
    let ok = (onb ?? []).filter(r => !r.first_invitation_at && !r.email_invited_at && !(r as any).invitation_message_id && !r.first_login_at && !taken.has(r.user_id));
    if (input.channel === 'whatsapp') {
      const targetIds = ok.map(r => r.user_id);
      const [{ data: wa, error: we }, { data: profiles, error: pe }] = targetIds.length ? await Promise.all([
        admin.from('broker_whatsapp_contacts').select('broker_id,whatsapp_phone').in('broker_id', targetIds),
        admin.from('profiles').select('id,phone').in('id', targetIds),
      ]) : [{ data: [], error: null }, { data: [], error: null }];
      if (we || pe) return json({ error: 'בדיקת מספרי WhatsApp נכשלה' }, 503);
      const personal = new Map((wa ?? []).map(r => [r.broker_id, r.whatsapp_phone]));
      const has = new Set((profiles ?? []).filter(p => brokerInvitationPhone(personal.get(p.id) ?? null, p.phone) !== null).map(p => p.id));
      ok = ok.filter(r => (drafts.get(r.user_id) ?? 0) > 1 && has.has(r.user_id));
    } else {
      const { data: pr, error: pe } = ok.length ? await admin.from('profiles').select('id,email').in('id', ok.map(r => r.user_id)) : { data: [], error: null };
      if (pe) return json({ error: 'בדיקת כתובות המייל נכשלה' }, 503);
      const mail = new Set((pr ?? []).filter(p => realEmail(p.email)).map(p => p.id));
      ok = ok.filter(r => (drafts.get(r.user_id) ?? 0) >= 1 && mail.has(r.user_id) && !r.email_invited_at && !!r.email_consent_at && !r.email_unsubscribed_at);
    }
    if (!ok.length) return json({ added: 0, batch_id: null });
    const batch_id = crypto.randomUUID();
    let added = 0;
    for (const r of ok) {
      const { error } = await admin.from('broker_invite_queue').insert({ broker_id: r.user_id, channel: input.channel, batch_id, created_by: caller.userId });
      if (!error) added++;
    }
    await admin.from('audit_logs').insert({ actor_id: caller.userId, action: 'super_admin.broker_invite_queue_add', target_table: 'broker_invite_queue', target_id: batch_id, details: { channel: input.channel, added } });
    return json({ added, batch_id });
  }
  if (input.action === 'return_to_pending') {
    const { data: r, error } = await admin.from('admin_broker_onboarding').update({ first_invitation_at: null, email_invited_at: null, invited_at: null, invitation_message_id: null }).eq('user_id', input.user_id).is('first_login_at', null).not('import_source', 'is', null).select('user_id').maybeSingle();
    if (error) return json({ error: 'ההחזרה נכשלה' }, 500);
    if (!r) return json({ error: 'החשבון כבר התחבר או אינו בתהליך הצטרפות' }, 409);
    await admin.from('broker_invite_queue').update({ status: 'returned', updated_at: new Date().toISOString() }).eq('broker_id', input.user_id).neq('status', 'returned');
    await admin.from('audit_logs').insert({ actor_id: caller.userId, action: 'super_admin.broker_return_to_pending', target_table: 'admin_broker_onboarding', target_id: input.user_id, details: {} });
    return json({ ok: true });
  }

  if (input.action === 'list') {
    const timing = (stage: string) => console.info('[admin-broker-contact] list timing', { stage, elapsed_ms: Date.now() - readStarted });
    timing('authorized');
    const sent = input.scope === 'sent';
    const rows = [];
    for (let start = 0; ; start += 500) {
      const base = admin.from('admin_broker_onboarding').select('user_id,contact_status,import_source,imported_license_number,yad2_total_listings,first_invitation_at,first_login_at,email_consent_at,email_invited_at,invited_at,created_at').not('import_source', 'is', null);
      if (signal) base.abortSignal(signal);
      const { data, error } = await (sent ? base.or('first_invitation_at.not.is.null,email_invited_at.not.is.null,invitation_message_id.not.is.null') : base.is('first_invitation_at', null).is('email_invited_at', null).is('invitation_message_id', null).is('first_login_at', null)).order('user_id').range(start, start + 499);
      if (error) return json({ error: 'קריאת הרשימה נכשלה' }, 500);
      rows.push(...(data ?? []));
      if ((data?.length ?? 0) < 500) break;
    }
    const pendingIds = sent ? [] : await readAllRows<string>((from, to) => {
      const query = admin.rpc('pending_import_account_ids').range(from, to);
      return signal ? query.abortSignal(signal) : query;
    });
    timing('eligibility');
    const pendingSet = new Set(pendingIds ?? []);
    const eligible = sent ? rows : rows.filter(row => pendingSet.has(row.user_id));
    const ids = eligible.map(r => r.user_id);
    if (!ids.length) return json({ brokers: [] });
    // Large id lists overflow the request URL, so `in` filters are read in chunks.
    const pooledRead = contactReadPool(signal);
    const inChunks = (make: (part: string[]) => any) => pooledRead<any>(ids, part => {
      const query = make(part);
      return signal ? query.abortSignal(signal) : query;
    });
    const brokerReads = await Promise.all([
      inChunks(p => admin.from('profiles').select('id,full_name,phone,email,avatar_url,city,broker_license_number,locked_broker_name,gender').in('id', p)),
      inChunks(p => admin.from('white_label_settings').select('user_id,agency_name,logo_url').in('user_id', p)),
      inChunks(p => admin.from('admin_approved_broker_licenses').select('user_id,license_number').in('user_id', p)),
      inChunks(p => admin.rpc('imported_account_inventory_counts', { owner_ids: p })).then(result => { timing('inventory'); return result; }),
      inChunks(p => admin.from('broker_license_verifications').select('user_id,license_number,verified_at').in('user_id', p)),
      inChunks(p => admin.from('user_roles').select('user_id').in('user_id', p).eq('role', 'developer')),
      admin.from('broker_import_jobs').select('checkpoint').in('status', ['running', 'pending']).limit(50),
      inChunks(p => admin.from('developers').select('workspace_owner_id,company_name,logo_url,yad2_total_projects').in('workspace_owner_id', p)),
      inChunks(p => admin.from('broker_whatsapp_contacts').select('broker_id,whatsapp_phone,whatsapp_link').in('broker_id', p)),
      inChunks(p => admin.from('broker_registry_no_matches').select('broker_id,license_number').in('broker_id', p)),
    ]);
    timing('enriched');
    brokerReads.forEach((r: any, i) => { if (r.error) console.error('[admin-broker-contact] broker read', i, r.error?.message ?? r.error); });
    if(brokerReads.some(result=>result.error))return json({error:'לא ניתן לקרוא את פרטי המתווכים כרגע'},503);
    const [{data:profiles},{data:offices},{data:licenses},{data:inventory,error:inventoryError},{data:verified},{data:devRoles},,{data:devCompanies},{data:whatsappContacts},{data:noMatches}]=brokerReads;
    if (inventoryError || !inventory || inventory.length !== ids.length) return json({ error: 'קריאת ספירת הפרויקטים והדירות נכשלה; יש לרענן ולנסות שוב' }, 500);
    const by = <T,>(rows: T[] | null | undefined, k: (x: T) => string) => { const m = new Map<string, T>(); for (const x of rows ?? []) if (!m.has(k(x))) m.set(k(x), x); return m; };
    const pM = by(profiles, (x: any) => x.id), invM = by(inventory as any[], (x: any) => x.user_id), waM = by(whatsappContacts, (x: any) => x.broker_id), verM = by(verified, (x: any) => x.user_id), licM = by(licenses, (x: any) => x.user_id), offM = by(offices, (x: any) => x.user_id), devM = by(devCompanies, (x: any) => x.workspace_owner_id);
    const devRoleSet = new Set((devRoles ?? []).map(d => d.user_id));
    // Broker whose ads an active import run is saving right now.
    const importingIds = new Set(((brokerReads[6] as any).data ?? []).flatMap((j: any) => j.checkpoint?.phase === 'importing' && j.checkpoint?.brokerId ? [String(j.checkpoint.brokerId)] : []));
    const noMatchKeys=new Set((noMatches??[]).map(r=>`${r.broker_id}:${r.license_number}`));
    const brokers = eligible.map(r => {
      const p = pM.get(r.user_id);
      const counts: any = invM.get(r.user_id);
      return { user_id: r.user_id, created_at: r.created_at, full_name: p?.full_name ?? '', phone: p?.phone ?? null, email: realEmail(p?.email) ? p?.email : null,
        whatsapp_phone: waM.get(r.user_id)?.whatsapp_phone ?? null,
        whatsapp_link: waM.get(r.user_id)?.whatsapp_link ?? null,
        license_number: verM.get(r.user_id)?.license_number ?? licM.get(r.user_id)?.license_number ?? r.imported_license_number ?? null,
        office_name: offM.get(r.user_id)?.agency_name ?? devM.get(r.user_id)?.company_name ?? null,
        office_logo_url: offM.get(r.user_id)?.logo_url ?? devM.get(r.user_id)?.logo_url ?? null, avatar_url: (p as any)?.avatar_url ?? null,
        profile_license: (p as any)?.broker_license_number ?? null, gender: (p as any)?.gender ?? null, city: (p as any)?.city ?? null,
        registry_no_match: noMatchKeys.has(`${r.user_id}:${p?.broker_license_number || verM.get(r.user_id)?.license_number || licM.get(r.user_id)?.license_number || r.imported_license_number || ''}`),
        license_verified: !!verM.get(r.user_id)?.verified_at || !!(p as any)?.locked_broker_name,
        is_developer: devRoleSet.has(r.user_id),
        drafts: Number(counts?.drafts ?? 0),
        projects: Number(counts?.projects ?? 0),
        apartments: Number(counts?.apartments ?? 0),
        yad2_total: Number.isFinite(Number((r as any).yad2_total_listings)) && (r as any).yad2_total_listings !== null ? Number((r as any).yad2_total_listings) : null,
        importing: importingIds.has(r.user_id),
        yad2_total_projects: (devM.get(r.user_id) as any)?.yad2_total_projects ?? null,
        contact_status: r.contact_status, first_login_at: r.first_login_at, first_invitation_at: r.first_invitation_at ?? null, email_consent_at: r.email_consent_at, email_invited_at: r.email_invited_at };
    });
    return json({ brokers });
  }

  const { data: row } = await admin.from('admin_broker_onboarding').select('user_id,first_login_at').eq('user_id', input.user_id).not('import_source', 'is', null).maybeSingle();
  if (!row) return json({ error: 'החשבון לא הוקם ביבוא' }, 404);
  if (row.first_login_at) return json({ error: 'המתווך כבר התחבר; פרטי ההתקשרות שלו מנוהלים על ידו' }, 400);
  if (input.office_name && !input.phone && !input.email && !input.gender) {
    const { data: updated, error: oe } = await admin.from('white_label_settings').update({ agency_name: input.office_name }).eq('user_id', input.user_id).select('user_id');
    const { error: ie } = !oe && !updated?.length ? await admin.from('white_label_settings').insert({ user_id: input.user_id, agency_name: input.office_name }) : { error: null };
    if (oe || ie) return json({ error: 'שמירת שם המשרד נכשלה' }, 500);
    await admin.from('audit_logs').insert({ actor_id: caller.userId, action: 'super_admin.broker_office_set', target_table: 'white_label_settings', target_id: input.user_id, details: { agency_name: input.office_name } });
    return json({ ok: true, complete: false });
  }
  if (input.gender && !input.phone && !input.email) {
    const { error: ge } = await admin.from('profiles').update({ gender: input.gender }).eq('id', input.user_id);
    if (ge) return json({ error: 'שמירת המגדר נכשלה' }, 500);
    await admin.from('audit_logs').insert({ actor_id: caller.userId, action: 'super_admin.broker_gender_set', target_table: 'profiles', target_id: input.user_id, details: { gender: input.gender } });
    return json({ ok: true, complete: false, gender: input.gender });
  }
  const phone = input.phone ? normalizePhone(input.phone) : null;
  if (input.phone && !phone) return json({ error: 'מספר נייד לא תקין (05X-XXXXXXX)' }, 400);
  const email = input.email ? input.email.toLowerCase() : null;
  if (email && !realEmail(email)) return json({ error: 'כתובת אימייל לא תקינה' }, 400);
  if (!phone && !email) return json({ error: 'יש להזין נייד או אימייל' }, 400);
  if (phone) {
    const { data: taken } = await admin.from('profiles').select('id').eq('phone', phone).neq('id', input.user_id).limit(1);
    if (taken?.length) return json({ error: 'מספר הנייד כבר משויך למשתמש אחר' }, 409);
  }
  if (email) {
    const { data: taken } = await admin.from('profiles').select('id').ilike('email', email).neq('id', input.user_id).limit(1);
    if (taken?.length) return json({ error: 'כתובת האימייל כבר משויכת למשתמש אחר' }, 409);
  }
  const { error: authError } = await admin.auth.admin.updateUserById(input.user_id, { ...(phone ? { phone: `+${phone}`, phone_confirm: true } : {}), ...(email ? { email, email_confirm: true } : {}) });
  if (authError) return json({ error: /already|exists/i.test(authError.message) ? 'הפרטים כבר משויכים לחשבון אחר' : 'עדכון החשבון נכשל' }, 400);
  const { data: profile, error: pe } = await admin.from('profiles').update({ ...(phone ? { phone } : {}), ...(email ? { email } : {}) }).eq('id', input.user_id).select('phone').single();
  if (pe) return json({ error: 'עדכון הפרופיל נכשל' }, 500);
  const complete = !!profile?.phone;
  await admin.from('admin_broker_onboarding').update(complete ? { contact_status: 'complete', contact_completed_at: new Date().toISOString(), contact_completed_by: caller.userId } : {}).eq('user_id', input.user_id);
  await admin.from('audit_logs').insert({ actor_id: caller.userId, action: 'super_admin.broker_contact_completed', target_table: 'profiles', target_id: input.user_id, details: { phone_set: !!phone, email_set: !!email, complete } });
  return json({ ok: true, complete });
};

const boundedReadActions = new Set(['list', 'history', 'imports', 'wa_avatars', 'followups', 'queue_list']);
Deno.serve(async req => {
  const action = await req.clone().json().then(body => String(body?.action ?? '')).catch(() => '');
  if (req.method !== 'POST' || !boundedReadActions.has(action)) return handleRequest(req);
  const controller = new AbortController();
  const started = Date.now();
  let timer: number | undefined;
  const deadline = new Promise<Response>(resolve => {
    timer = setTimeout(() => {
      console.warn('[admin-broker-contact] deadline', { action, elapsed_ms: Date.now() - started });
      controller.abort();
      resolve(json({ error: 'הטעינה ארכה יותר מהצפוי. נסו שוב בעוד רגע.', retryable: false, code: 'admin_broker_contact_deadline' }, 503));
    }, 25000);
  });
  try { return await Promise.race([handleRequest(req, controller.signal), deadline]); }
  catch (error) {
    console.error('[admin-broker-contact] read failed', { action, elapsed_ms: Date.now() - started, message: error instanceof Error ? error.name : 'unknown' });
    return json({ error: 'לא ניתן לטעון את הנתונים כרגע. נסו שוב בעוד רגע.', retryable: false, code: 'admin_broker_contact_unavailable' }, 503);
  }
  finally { clearTimeout(timer); }
});
