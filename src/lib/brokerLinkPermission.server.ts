import { scopeBrokerRun } from './brokerJourneyRun';
import { brokerVoiceChoice } from './brokerVoiceChoice';

type Admin = (typeof import('@/integrations/supabase/client.server'))['supabaseAdmin'];
type Event = { kind: string; detail: unknown } | null;
const detail = (event: Event): Record<string, unknown> => event?.detail && typeof event.detail === 'object' && !Array.isArray(event.detail) ? event.detail as Record<string, unknown> : {};

/** Only a different affirmative received after the permission question is consent. */
export function validBrokerLinkPermission(question: Event, decision: Event): boolean {
  const asked = detail(question); const confirmed = detail(decision);
  // A first yes to the invitation itself (a tap on "כן, בטח" or any positive answer) is the consent for the account button.
  // A typed or tapped "send me a link" is its own explicit consent.
  if (decision?.kind === 'login_link_requested' && confirmed['explicit_link_request'] === true && typeof confirmed['inbound_message_id'] === 'string') return true;
  if (decision?.kind === 'login_link_requested' && confirmed['first_yes'] === true && asked['first_yes'] === true && typeof confirmed['inbound_message_id'] === 'string') return true;
  return decision?.kind === 'login_link_requested' && asked['permission_version'] === 2
    && confirmed['explicit_confirmation'] === true && brokerVoiceChoice(String(confirmed['text'] ?? '')) === 'accept'
    && typeof confirmed['inbound_message_id'] === 'string' && !!confirmed['inbound_message_id']
    && confirmed['inbound_message_id'] !== asked['inbound_message_id']
    && confirmed['question_message_id'] === asked['message_id'] && !!asked['message_id'];
}

export async function readBrokerLinkPermission(admin: Admin, brokerId: string, runStarted: string | null) {
  const [question, decision] = await Promise.all([
    scopeBrokerRun(admin.from('broker_outreach_events').select('kind,detail').eq('broker_id', brokerId).in('kind', ['initial_reply_accepted', 'permission_question_sent']), runStarted).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    scopeBrokerRun(admin.from('broker_outreach_events').select('kind,detail').eq('broker_id', brokerId).in('kind', ['login_link_requested', 'login_link_declined']), runStarted).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (question.error || decision.error) throw question.error ?? decision.error;
  return { question: question.data, decision: decision.data, allowed: validBrokerLinkPermission(question.data, decision.data), questionDetail: detail(question.data) };
}