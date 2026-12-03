import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { firstContactBody, fillFirstContact } from '../../supabase/functions/_shared/brokerInvitationTemplate';
import { OFFICIAL_WABA_PHONE } from './officialWa';
import { publicUrl } from './publicUrl';

/** The unguessable saved unsubscribe token authorizes only removal, never account access. */
export async function unsubscribeAccountInvitation(url: string) {
  const token = new URL(url).searchParams.get('token');
  if (!token || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) return new Response('קישור הסרה לא תקין', { status: 400 });
  const { error } = await supabaseAdmin.from('admin_broker_onboarding').update({ email_unsubscribed_at: new Date().toISOString() }).eq('email_unsubscribe_token', token).is('email_unsubscribed_at', null);
  return new Response(error ? 'ההסרה לא הושלמה. נסו שוב.' : 'הוסרת מדיוור ההזמנות של טוראף.', { status: error ? 503 : 200, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export async function emailReinvitationDetails(brokerId: string) {
  const [{ data: profile, error }, { data: onboarding, error: stateError }] = await Promise.all([
    supabaseAdmin.from('profiles').select('id,full_name,email,gender').eq('id', brokerId).single(),
    supabaseAdmin.from('admin_broker_onboarding').select('email_unsubscribed_at').eq('user_id', brokerId).maybeSingle(),
  ]);
  if (error || stateError || !profile) throw new Error('לא ניתן לקרוא את פרטי החשבון.');
  if (!profile.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email) || /\.(invalid|test|local)$/i.test(profile.email)) throw new Error('אין כתובת אימייל תקינה שמורה בחשבון.');
  if (onboarding?.email_unsubscribed_at) throw new Error('הנמען ביקש הסרה מדיוור. לא נשלחה הזמנה.');
  if (!process.env['LOVABLE_API_KEY'] || !process.env['RESEND_API_KEY']) throw new Error('שירות האימייל אינו מחובר.');
  return { ...profile, email: profile.email };
}

/** Only called after server authorization and an explicit preservation-safe restart. */
export async function sendAdminEmailReinvitation(brokerId: string, requestId: string, actorId: string) {
  const profile = await emailReinvitationDetails(brokerId);
  const { data: previous, error: previousError } = await supabaseAdmin.from('admin_email_reinvitation_sends').select('status,message_id').eq('request_id', requestId).eq('broker_id', brokerId).maybeSingle();
  if (previousError) throw new Error('לא ניתן לבדוק את מצב השליחה.');
  if (previous?.status === 'accepted' && previous.message_id) return { accepted: true, messageId: previous.message_id };
  if (previous) throw new Error('שליחה קודמת דורשת בדיקה. לא נשלחה הודעה נוספת.');
  const { data: claimed, error: claimError } = await supabaseAdmin.rpc('claim_admin_email_reinvitation', { _broker: brokerId, _request: requestId, _actor: actorId });
  if (claimError || !claimed) throw new Error('ההזמנה השתנתה או ששליחה כבר פעילה. רעננו ובדקו את ההיסטוריה.');
  let accepted = false;
  let rejected = false;
  let attempted = false;
  try {
    const { data: state, error: stateError } = await supabaseAdmin.from('admin_broker_onboarding').select('email_unsubscribe_token').eq('user_id', brokerId).single();
    if (stateError || !state?.email_unsubscribe_token) throw new Error('לא ניתן להכין קישור הסרה.');
    const { data: listing } = await supabaseAdmin.from('listings').select('address,city').eq('workspace_owner_id', brokerId).eq('source', 'yad2').not('address', 'is', null).order('created_at', { ascending: false }).limit(1).maybeSingle();
    const firstName = profile.full_name?.trim().split(/\s+/)[0] || 'מתווך';
    const address = listing?.address ? [listing.address, listing.city].filter(Boolean).join(', ') : null;
    const body = fillFirstContact(firstContactBody('email'), firstName, address).replace('אם כן,', profile.gender === 'female' ? 'אם תרצי,' : 'אם תרצה,');
    const waLink = `https://wa.me/${OFFICIAL_WABA_PHONE}?text=${encodeURIComponent(`היי, כאן ${firstName}. אשמח לשמוע עוד על TORAFF`)}`;
    const unsubscribe = publicUrl(`/api/public/account-invitation/unsubscribe?token=${state.email_unsubscribe_token}`);
    const subject = `היי ${firstName}, הזמנה למרחב האישי בטוראף`;
    const gatewayKey = process.env['LOVABLE_API_KEY'];
    const emailKey = process.env['RESEND_API_KEY'];
    if (!gatewayKey || !emailKey) throw new Error('שירות האימייל אינו מחובר.');
    attempted = true;
    const response = await fetch('https://connector-gateway.lovable.dev/resend/emails', {
      method: 'POST', signal: AbortSignal.timeout(20000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gatewayKey}`, 'X-Connection-Api-Key': emailKey, 'Idempotency-Key': `reinvite-${requestId}` },
      body: JSON.stringify({ from: `TORAFF <${process.env['RESEND_FROM_EMAIL'] || 'join@toraff.co.il'}>`, to: [profile.email], subject,
        text: `${body}\n\nפתיחת שיחת וואטסאפ לקבלת גישה:\n${waLink}\n\nהסרה מדיוור:\n${unsubscribe}`,
        headers: { 'List-Unsubscribe': `<${unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }, tags: [{ name: 'type', value: 'first_contact' }] }),
    });
    if (!response.ok) { rejected = response.status >= 400 && response.status < 500 && response.status !== 408; throw new Error('שירות האימייל לא אישר את השליחה.'); }
    const result = await response.json() as { id?: string };
    if (!result.id) throw new Error('לא התקבל אישור שליחה. יש לבדוק את ההיסטוריה לפני ניסיון נוסף.');
    accepted = true;
    const { error: saveError } = await supabaseAdmin.from('admin_email_reinvitation_sends').update({ status: 'accepted', message_id: result.id }).eq('request_id', requestId);
    if (saveError) throw new Error('השליחה התקבלה אך שמירת האישור דורשת בדיקה. אין לשלוח שוב.');
    await supabaseAdmin.from('admin_broker_onboarding').update({ email_message_id: result.id }).eq('user_id', brokerId).eq('invitation_link_token', requestId);
    await supabaseAdmin.from('broker_invitation_emails').insert({ broker_id: brokerId, created_by: actorId, to_email: profile.email, subject, body_text: body, links: [{ label: 'פתיחת שיחת וואטסאפ', url: waLink }, { label: 'הסרה מרשימת התפוצה', url: unsubscribe }], message_id: result.id, is_demo: false });
    return { accepted: true, messageId: result.id };
  } catch (error) {
    if (!accepted) await supabaseAdmin.from('admin_email_reinvitation_sends').update({ status: !attempted || rejected ? 'rejected' : 'unknown' }).eq('request_id', requestId);
    throw error instanceof Error ? error : new Error('לא ניתן לאשר שליחה. פרטי החשבון לא שונו.');
  }
}