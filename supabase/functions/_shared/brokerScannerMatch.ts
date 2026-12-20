// Matches one reply from the Yad2 official WhatsApp to the exact scanner request it answers.
// Never by "the latest pending request": only by the request we sent (quoted message id, the ad URL or ad id),
// the broker name in the reply, or the WhatsApp number in it. Anything unmatched or ambiguous is logged, never saved.

export type ScannerMatchCandidate = {
  id: string;
  broker_id: string;
  status: string;
  provider_message_id: string | null;
  source_url: string;
  send_reserved_at: string | null;
  reply_deadline: string | null;
  /** The broker's name (profile tokens) appears in the reply. Computed by the database. */
  name_hit: boolean;
  /** The broker's saved WhatsApp number, if any. */
  saved_phone: string | null;
};

export type ScannerMatchReply = { quoted_id: string | null; text: string; event_at: number; created_at: number; phone: string | null };

export type ScannerMatchResult =
  | { job_id: string; evidence: 'request' | 'phone' | 'name' }
  | { job_id: null; reason: 'wait_for_send' | 'unmatched_reply' | 'ambiguous_reply' | 'late_reply' };

/** How long a request on the line stays a possible owner of a reply (also used for conflicts). */
export const SCANNER_MATCH_WINDOW_MS = 6 * 60 * 60 * 1000;
/** A reply may arrive before the send commit records the provider message id; keep it for replay this long. */
export const SCANNER_SEND_COMMIT_GRACE_MS = 120_000;

/** The Yad2 ad id in a listing URL, for example abc123 in /realestate/item/abc123. */
export function yad2ItemId(url: string): string | null {
  return url.match(/\/realestate\/item\/([a-zA-Z0-9]+)/)?.[1] ?? null;
}

function mentionsRequest(job: ScannerMatchCandidate, reply: ScannerMatchReply) {
  if (reply.quoted_id && job.provider_message_id && reply.quoted_id === job.provider_message_id) return true;
  const item = yad2ItemId(job.source_url);
  return !!item && item.length >= 5 && new RegExp(`(?<![A-Za-z0-9])${item}(?![A-Za-z0-9])`).test(reply.text);
}

export function matchScannerReply(reply: ScannerMatchReply, all: ScannerMatchCandidate[]): ScannerMatchResult {
  const sentAt = (j: ScannerMatchCandidate) => Date.parse(j.send_reserved_at ?? '');
  // Only requests sent on this line shortly before the reply can own it.
  const jobs = all.filter(j => Number.isFinite(sentAt(j)) && sentAt(j) <= reply.event_at + 5000 && sentAt(j) >= reply.event_at - SCANNER_MATCH_WINDOW_MS);
  const sendingRecently = all.some(j => j.status === 'sending') && Date.now() - reply.created_at < SCANNER_SEND_COMMIT_GRACE_MS;

  const byRequest = jobs.filter(j => mentionsRequest(j, reply));
  const phoneBrokers = new Set(jobs.filter(j => !!reply.phone && j.saved_phone === reply.phone).map(j => j.broker_id));
  const nameBrokers = new Set(jobs.filter(j => j.name_hit).map(j => j.broker_id));

  let broker: string | null = null;
  let evidence: 'request' | 'phone' | 'name' = 'name';
  const requestBrokers = new Set(byRequest.map(j => j.broker_id));
  if (requestBrokers.size > 1) return { job_id: null, reason: 'ambiguous_reply' };
  if (requestBrokers.size === 1) {
    broker = [...requestBrokers][0];
    // The name or number in the reply must not point only to someone else.
    const identity = new Set([...phoneBrokers, ...nameBrokers]);
    if (identity.size && !identity.has(broker)) return { job_id: null, reason: 'ambiguous_reply' };
    evidence = 'request';
  } else if (phoneBrokers.size > 1) {
    return { job_id: null, reason: 'ambiguous_reply' };
  } else if (phoneBrokers.size === 1) {
    broker = [...phoneBrokers][0];
    if (nameBrokers.size && !nameBrokers.has(broker)) return { job_id: null, reason: 'ambiguous_reply' };
    evidence = 'phone';
  } else if (nameBrokers.size > 1) {
    return { job_id: null, reason: 'ambiguous_reply' };
  } else if (nameBrokers.size === 1) {
    broker = [...nameBrokers][0];
  } else {
    return { job_id: null, reason: sendingRecently ? 'wait_for_send' : 'unmatched_reply' };
  }

  const mine = jobs.filter(j => j.broker_id === broker);
  const open = mine.find(j => j.status === 'awaiting_reply');
  if (!open) return { job_id: null, reason: mine.some(j => j.status === 'sending') && sendingRecently ? 'wait_for_send' : 'late_reply' };
  const deadline = Date.parse(open.reply_deadline ?? '');
  if (Number.isFinite(deadline) && reply.event_at > deadline) return { job_id: null, reason: 'late_reply' };
  return { job_id: open.id, evidence };
}
