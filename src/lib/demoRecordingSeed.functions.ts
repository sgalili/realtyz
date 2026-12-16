import { DEFAULT_CREDITS_PER_ILS } from '@/lib/credits';
import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { RECORDING_CREDITS, buildRecordingActivity, buildRecordingDashboard, buildRecordingCampaigns, buildRecordingSeed } from './demoRecordingSeed';

/**
 * Super admin only: fills a real recording workspace (for tutorial videos) with the fictional demo
 * properties and clients. Runs once per workspace; Rita autopilot stays off on every seeded client.
 */
export const seedRecordingWorkspace = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ phone: z.string().max(25), origin: z.string().url().startsWith('https://') }).strict().parse(input))
  .handler(async ({ data, context }) => {
    const { data: admin, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
    if (error || !admin) throw new Error('פעולה לסופר אדמין בלבד.');
    const digits = data.phone.replace(/\D/g, '');
    const local = /^9725\d{8}$/.test(digits) ? `0${digits.slice(3)}` : digits;
    if (!/^05\d{8}$/.test(local)) throw new Error('יש להזין נייד ישראלי תקין.');
    const intl = `972${local.slice(1)}`;
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    // Accounts created silently by a super admin carry the number in the phone field or in a placeholder email (972…@…).
    const { data: profiles, error: profileError } = await supabaseAdmin.from('profiles').select('id').or(`phone.eq.${local},phone.eq.${intl},phone.eq.+${intl},email.ilike.${intl}@*`).limit(2);
    if (profileError) throw new Error('חיפוש החשבון נכשל.');
    if (!profiles?.length) throw new Error('לא נמצא חשבון עם המספר הזה. יש ליצור אותו קודם.');
    if (profiles.length > 1) throw new Error('נמצא יותר מחשבון אחד עם המספר הזה.');
    const owner = profiles[0].id;
    if (owner === context.userId) throw new Error('יש לבחור חשבון צילום נפרד, לא את החשבון שלך.');
    // Stored image links always use the live site, even when the button is pressed in a preview.
    const site = 'https://toraff.co.il';
    const seed = buildRecordingSeed(owner, site);
    // Photos: each recording property takes the photos of one imported Yad2 listing of the same deal type. Agency logos sit at
    // the start or the end of such galleries and are often PNG, so the first two, the last two and every PNG are left out.
    const { data: pool } = await supabaseAdmin.from('listings').select('deal_type, media_photos').eq('source', 'yad2').neq('workspace_owner_id', owner).not('media_photos', 'is', null).order('created_at', { ascending: false }).limit(300);
    const photoSets = (deal: string) => (pool ?? []).filter(r => r.deal_type === deal && Array.isArray(r.media_photos))
      .map(r => (r.media_photos as unknown[]).filter((u): u is string => typeof u === 'string' && /^https:\/\//.test(u)))
      .map(list => list.slice(2, -2).filter(u => !/\.png(\?|$)/i.test(u)).slice(0, 8))
      .filter(list => list.length >= 4).sort(() => Math.random() - 0.5);
    const sets = { sale: photoSets('sale'), rent: photoSets('rent') } as Record<string, string[][]>;
    const fromPool = new Set<string>();
    for (const listing of seed.listings) {
      const set = sets[listing.deal_type]?.shift();
      if (set) { Object.assign(listing, { media_photos: set, image_url: set[0] }); fromPool.add(listing.slug); }
    }
    await supabaseAdmin.from('profiles').update(seed.profile as never).eq('id', owner);
    // Office logo: the square app mark, never the wide wordmark.
    const squareLogo = `${site}/icon-512.png`;
    const { data: brand } = await supabaseAdmin.from('white_label_settings').select('id').eq('user_id', owner).maybeSingle();
    if (brand) await supabaseAdmin.from('white_label_settings').update({ logo_url: squareLogo, landscape_logo_url: null, agency_name: `${seed.profile.full_name} נדל״ן` } as never).eq('user_id', owner);
    else await supabaseAdmin.from('white_label_settings').insert({ user_id: owner, logo_url: squareLogo, agency_name: `${seed.profile.full_name} נדל״ן` } as never);
    // Each step runs only if it is missing, so a repeated click finishes a partly filled account without duplicates.
    const { data: existing } = await supabaseAdmin.from('listings').select('id, slug, description').eq('workspace_owner_id', owner).like('slug', 'demo-rec-%');
    if (existing?.length) {
      const idBySlug = new Map(existing.map(row => [row.slug as string, row.id as string]));
      for (const listing of seed.listings) {
        const id = idBySlug.get(listing.slug);
        if (!id) continue;
        // The recording account's photos are always replaced: older runs left dead preview links and agency logos.
        if (fromPool.has(listing.slug)) await supabaseAdmin.from('listings').update({ media_photos: listing.media_photos, image_url: listing.image_url } as never).eq('id', id);
        const row = existing.find(r => r.id === id);
        if (/מומצא|הדמיה|להדגמה/.test(String(row?.description ?? ''))) await supabaseAdmin.from('listings').update({ description: listing.description, long_description: listing.long_description } as never).eq('id', id);
        for (const lead of seed.leads) if (lead.linked_listing_id === listing.id) lead.linked_listing_id = id;
        for (const link of seed.leadListings) if (link.listing_id === listing.id) link.listing_id = id;
        for (const pair of seed.owners) if (pair[0] === listing.id) pair[0] = id;
        listing.id = id;
      }
    } else {
      const listings = await supabaseAdmin.from('listings').insert(seed.listings as never);
      if (listings.error) throw new Error(`הוספת הנכסים נכשלה: ${listings.error.message}`);
    }
    // Earlier seeds flagged the clients as is_demo, which hides them from every list and counter: turn them into real rows.
    const { data: hidden } = await supabaseAdmin.from('leads').select('id, preferences').eq('workspace_owner_id', owner).eq('is_demo', true);
    for (const row of hidden ?? []) await supabaseAdmin.from('leads').update({ is_demo: false, preferences: { ...((row.preferences ?? {}) as Record<string, unknown>), recording_seed: true } } as never).eq('id', row.id);
    const { count } = await supabaseAdmin.from('leads').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', owner).contains('preferences', { recording_seed: true });
    let addedLeads = 0;
    if (!count) {
    const leads = await supabaseAdmin.from('leads').insert(seed.leads as never);
    if (leads.error) throw new Error(`הוספת הלקוחות נכשלה: ${leads.error.message}`);
    for (const [id, leadId] of seed.owners) await supabaseAdmin.from('listings').update({ extracted_from_lead_id: leadId } as never).eq('id', id);
    const links = await supabaseAdmin.from('lead_listings').insert(seed.leadListings as never);
    if (links.error) throw new Error(`קישור הלקוחות לנכסים נכשל: ${links.error.message}`);
    addedLeads = seed.leads.length;
    // New clients: tours, tasks and call notes from an earlier run point to clients that no longer exist, so they are rebuilt.
    await supabaseAdmin.from('property_tours').delete().eq('owner_id', owner).contains('metadata', { recording_seed: true });
    await supabaseAdmin.from('scheduled_items').delete().eq('workspace_owner_id', owner).contains('metadata', { recording_seed: true });
    await supabaseAdmin.from('interaction_activity_log').delete().eq('workspace_owner_id', owner).contains('metadata', { recording_seed: true });
    }
    // Activity and campaigns are built from the rows in the database, so a repeated click completes whatever is missing.
    const [{ data: dbLeads }, { data: dbListings }] = await Promise.all([
      supabaseAdmin.from('leads').select('id,full_name,phone_number,preferences').eq('workspace_owner_id', owner).contains('preferences', { recording_seed: true }),
      supabaseAdmin.from('listings').select('id,property_title,address,city,deal_type').eq('workspace_owner_id', owner).like('slug', 'demo-rec-%'),
    ]);
    const leadRows = (dbLeads ?? []) as never[]; const listingRows = (dbListings ?? []) as never[];
    const activity = buildRecordingActivity(owner, leadRows, listingRows);
    const notes: string[] = [];
    const { count: tourCount } = await supabaseAdmin.from('property_tours').select('id', { count: 'exact', head: true }).eq('owner_id', owner).contains('metadata', { recording_seed: true });
    if (!tourCount && activity.tours.length) { const r = await supabaseAdmin.from('property_tours').insert(activity.tours as never); if (r.error) notes.push(`סיורים: ${r.error.message}`); }
    const { count: taskCount } = await supabaseAdmin.from('scheduled_items').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', owner).contains('metadata', { recording_seed: true });
    if (!taskCount) { const r = await supabaseAdmin.from('scheduled_items').insert(activity.tasks as never); if (r.error) notes.push(`משימות: ${r.error.message}`); }
    const { count: logCount } = await supabaseAdmin.from('interaction_activity_log').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', owner).contains('metadata', { recording_seed: true });
    if (!logCount) { const r = await supabaseAdmin.from('interaction_activity_log').insert(activity.activity as never); if (r.error) notes.push(`שיחות והערות: ${r.error.message}`); }
    // Digital signatures: a few documents in every status, so the signatures page and its counter are never empty.
    const { count: docCount } = await supabaseAdmin.from('closing_documents').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', owner).contains('fields', { recording_seed: true });
    if (!docCount && leadRows.length) {
      const L = leadRows as Array<{ id: string; full_name: string | null }>;
      const P = listingRows as Array<{ id: string; property_title: string | null; deal_type: string | null }>;
      const day = 86400000; const now = Date.now();
      const plan: Array<[number, string, string, string]> = [
        [0, 'tour_agreement', 'הסכם סיור בנכס', 'signed_approved'],
        [1, 'offer_letter', 'הצעת רכישה', 'signed'],
        [2, 'lease_agreement', 'חוזה שכירות', 'viewed'],
        [3, 'tour_agreement', 'הסכם סיור בנכס', 'sent'],
      ];
      const docs = plan.filter(([i]) => L[i]).map(([i, template, title, state], n) => {
        const sent = new Date(now - (n + 1) * day).toISOString();
        const signed = state.startsWith('signed') ? new Date(now - n * day - 3600000).toISOString() : null;
        const listing = P[n % Math.max(P.length, 1)];
        return {
          user_id: owner, workspace_owner_id: owner, lead_id: L[i].id, listing_id: listing?.id ?? null,
          template_key: template, title: `${title}${listing?.property_title ? ` · ${listing.property_title}` : ''}`,
          sign_token: crypto.randomUUID().replace(/-/g, ''), signer_name: L[i].full_name,
          status: state.startsWith('signed') ? 'signed' : state, sent_at: sent,
          viewed_at: state === 'sent' ? null : new Date(now - n * day - 7200000).toISOString(), signed_at: signed,
          approved_at: state === 'signed_approved' ? new Date(now - n * day).toISOString() : null,
          fields: { recording_seed: true },
        };
      });
      const r = await supabaseAdmin.from('closing_documents').insert(docs as never); if (r.error) notes.push(`חתימות: ${r.error.message}`);
    }
    // Dashboard key figures: hot leads (a reply in the last day), closed deals this month and upcoming meetings.
    // The times are refreshed on every click, so the figures never fall back to zero.
    const seededLeads = (dbLeads ?? []) as Array<{ id: string; full_name: string | null; preferences: Record<string, unknown> | null }>;
    for (const [i, lead] of seededLeads.entries()) {
      const hours = i % 2 === 0 ? 1 + i : 30 + i * 5;
      await supabaseAdmin.from('leads').update({ last_interaction_at: new Date(Date.now() - hours * 3600000).toISOString(), ...(i % 4 === 3 ? { lead_stage: 'closed' } : {}) } as never).eq('id', lead.id);
    }
    const { count: meetingCount } = await supabaseAdmin.from('meetings').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', owner).eq('status', 'scheduled').gte('starts_at', new Date().toISOString()).contains('metadata', { recording_seed: true });
    if (!meetingCount && seededLeads.length) {
      const day = 86400000;
      const rows = seededLeads.slice(0, 3).map((lead, i) => {
        const start = new Date(Date.now() + (i + 1) * day); start.setHours(10 + i * 3, 0, 0, 0);
        // No phone and reminders marked as done: a recording meeting never sends a WhatsApp reminder.
        return { user_id: owner, workspace_owner_id: owner, lead_id: lead.id, lead_name: lead.full_name, lead_phone: null, title: `פגישת היכרות עם ${lead.full_name ?? 'לקוח'}`, description: 'פגישה במשרד לסגירת פרטים ולתיאום המשך.', location: 'המשרד, רעננה', starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 3600000).toISOString(), status: 'scheduled', timezone: 'Asia/Jerusalem', call_reminder_status: 'sent', reminder_1h_sent_at: new Date().toISOString(), metadata: { recording_seed: true } };
      });
      const r = await supabaseAdmin.from('meetings').insert(rows as never); if (r.error) notes.push(`פגישות: ${r.error.message}`);
    }
    // Dashboard cards: chats, listings spotted in chats, matches and market alerts.
    const board = buildRecordingDashboard(owner, leadRows, listingRows);
    const { count: chatCount } = await supabaseAdmin.from('messages').select('id', { count: 'exact', head: true }).contains('metadata', { recording_seed: true }).in('lead_id', board.messages.map(m => m.lead_id));
    if (!chatCount && board.messages.length) { const r = await supabaseAdmin.from('messages').insert(board.messages as never); if (r.error) notes.push(`צ׳אטים: ${r.error.message}`); }
    const { count: pendingCount } = await supabaseAdmin.from('listings').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', owner).like('slug', 'rec-pending-%');
    if (!pendingCount) { const r = await supabaseAdmin.from('listings').insert(board.pendingListings as never); if (r.error) notes.push(`נכסים שזוהו: ${r.error.message}`); }
    const { count: matchCount } = await supabaseAdmin.from('deal_room_matches').select('id', { count: 'exact', head: true }).eq('broker_id', owner);
    if (!matchCount && board.matches.length) { const r = await supabaseAdmin.from('deal_room_matches').insert(board.matches as never); if (r.error) notes.push(`התאמות: ${r.error.message}`); }
    const { count: jobCount } = await supabaseAdmin.from('buyer_search_jobs').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', owner).contains('criteria', { recording_seed: true });
    if (!jobCount && board.buyerSearchJobs.length) { const r = await supabaseAdmin.from('buyer_search_jobs').insert(board.buyerSearchJobs as never); if (r.error) notes.push(`חיפושי קונים: ${r.error.message}`); }
    const { count: alertCount } = await supabaseAdmin.from('escalation_alerts').select('id', { count: 'exact', head: true }).eq('user_id', owner).contains('metadata', { recording_seed: true });
    if (!alertCount) { const r = await supabaseAdmin.from('escalation_alerts').insert(board.alerts as never); if (r.error) notes.push(`התראות שוק: ${r.error.message}`); }
    // Campaign history needs the connected personal WhatsApp; the job type is copied from a real personal campaign row.
    const { data: wa } = await supabaseAdmin.from('workspace_whatsapp_settings').select('green_api_instance_id,qr_status').eq('workspace_owner_id', owner).maybeSingle();
    let campaigns = 0;
    if (wa?.green_api_instance_id && wa.qr_status === 'connected') {
      const { count: campaignCount } = await supabaseAdmin.from('campaign_activity_queue').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', owner).contains('payload', { recording_seed: true });
      const { data: sample } = await supabaseAdmin.from('campaign_activity_queue').select('activity_type').not('wa_instance_id', 'is', null).limit(1).maybeSingle();
      if (!campaignCount && sample?.activity_type) {
        const rows = buildRecordingCampaigns(owner, wa.green_api_instance_id, sample.activity_type, leadRows);
        const r = await supabaseAdmin.from('campaign_activity_queue').insert(rows as never);
        if (r.error) notes.push(`קמפיינים: ${r.error.message}`); else campaigns = new Set(rows.map(row => (row.payload as { wa_batch: string }).wa_batch)).size;
      } else if (!campaignCount) notes.push('קמפיינים: לא נמצא סוג משימה של קמפיין אישי');
    } else notes.push('קמפיינים: יתווספו אחרי חיבור הוואטסאפ האישי ולחיצה נוספת');
    // Wallet: exactly 485 credits, so the dashboard, wallet and every badge show the same number.
    const { data: wallet } = await supabaseAdmin.from('credit_wallets').select('balance_ils').eq('user_id', owner).maybeSingle();
    const targetIls = RECORDING_CREDITS / DEFAULT_CREDITS_PER_ILS;
    const delta = Math.round((targetIls - Number(wallet?.balance_ils ?? 0)) * 100) / 100;
    if (delta !== 0) {
      const { error: creditError } = await context.supabase.rpc('admin_adjust_credit' as never, { _user_id: owner, _amount: delta, _reason: 'יתרת חשבון הצילום' } as never);
      if (creditError) notes.push('עדכון הקרדיטים נכשל');
    }
    await supabaseAdmin.from('audit_logs').insert({ actor_id: context.userId, action: 'super_admin.recording_workspace_seed', target_table: 'profiles', target_id: owner, details: { listings: seed.listings.length, leads: addedLeads, campaigns, notes } } as never);
    return { listings: seed.listings.length, leads: addedLeads, photosOnly: !addedLeads, tours: activity.tours.length, tasks: activity.tasks.length, campaigns, notes };
  });
