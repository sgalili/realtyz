export { acceptsInvitedBrokerCall } from '../../supabase/functions/_shared/invitedBrokerReply';

export function invitedBrokerCallStage(firstLoginAt: unknown): 'invited' | 'onboarded_welcome' {
  return typeof firstLoginAt === 'string' && firstLoginAt.length > 0 ? 'onboarded_welcome' : 'invited';
}