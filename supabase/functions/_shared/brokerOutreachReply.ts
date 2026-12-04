export function outreachReply(text: string): 'positive' | 'opt_out' | 'unknown' {
  const value=text.trim().replace(/[.!?]+$/g,'').trim();
  if(/^(הסר|הסרה|לא מעוניין|לא מעוניינת|אל תשלחו|stop|unsubscribe)$/i.test(value))return 'opt_out';
  if(/^(כן|מעוניין|מעוניינת|אשמח לשמוע|שלחי פרטים|שלחו פרטים|נשמע מעניין)$/i.test(value))return 'positive';
  return 'unknown';
}

/** A known sender's opt-out applies even when they quote the access link. */
export function brokerReplyContext(text: string, replyTo: string | null): string | null {
  return outreachReply(text) === 'opt_out' ? null : replyTo;
}

/** Missing journeys are eligible only when a durable accepted Meta invitation exists. */
export function shouldRecoverBrokerInvitationHandoff(journey: { broker_id: string } | null, acceptedInvitation: { broker_id: string; message_id: string | null } | null): acceptedInvitation is { broker_id: string; message_id: string } {
  return !journey && !!acceptedInvitation?.message_id;
}