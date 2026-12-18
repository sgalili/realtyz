import { brokerFailure } from './brokerRecovery.ts';

/** Read-only snapshot; caller authorization remains in the scanner endpoint. */
export async function readBrokerScannerStatus(db: any, brokerId: string | undefined, signal: AbortSignal) {
  const [settings, job, events, contact, busy, overview] = await Promise.all([
    db.from('broker_wa_scanner_settings').select('*').eq('id', true).abortSignal(signal).maybeSingle(),
    brokerId ? db.from('broker_wa_scanner_jobs').select('id,status,last_error,provider_status,reply_deadline,updated_at,created_at,queue_priority,next_source_at,lease_until,send_reserved_at').eq('broker_id', brokerId).order('created_at', { ascending: false }).limit(1).abortSignal(signal).maybeSingle() : { data: null, error: null },
    db.from('broker_wa_scanner_events').select('id', { head: true, count: 'exact' }).eq('status', 'needs_manual').abortSignal(signal),
    brokerId ? db.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id', brokerId).eq('workspace_owner_id', brokerId).abortSignal(signal).maybeSingle() : { data: null, error: null },
    db.from('broker_wa_scanner_jobs').select('status,reply_deadline,send_reserved_at').in('status', ['sending', 'awaiting_reply']).limit(1).abortSignal(signal).maybeSingle(),
    !brokerId ? db.rpc('get_broker_discovery_overview').abortSignal(signal) : { data: undefined, error: null },
  ]);
  for (const [name, result] of [['settings', settings], ['job', job], ['events', events], ['contact', contact], ['queue', busy], ['overview', overview]] as const) {
    if (result.error) throw brokerFailure(`scanner_${name}_read_failed`, result.error);
  }
  let queueAhead = 0;
  const row = job.data;
  if (row && ['pending_source', 'reading_source', 'ready'].includes(row.status)) {
    const ahead = await db.from('broker_wa_scanner_jobs').select('id', { head: true, count: 'exact' }).in('status', ['pending_source', 'reading_source', 'ready']).or(`queue_priority.gt.${row.queue_priority},and(queue_priority.eq.${row.queue_priority},created_at.lt.${row.created_at}),and(queue_priority.eq.${row.queue_priority},created_at.eq.${row.created_at},id.lt.${row.id})`).abortSignal(signal);
    if (ahead.error) throw brokerFailure('scanner_queue_read_failed', ahead.error);
    queueAhead = ahead.count ?? 0;
  }
  const outstandingUntil = busy.data?.status === 'awaiting_reply' ? busy.data.reply_deadline : busy.data?.send_reserved_at ? new Date(Date.parse(busy.data.send_reserved_at) + 90000).toISOString() : null;
  // Name the account that holds the scanner line's own number, so the admin can remove it in one place.
  let phoneConflict: { broker_id: string; name: string | null; source: string | null } | null = null;
  if (!brokerId && settings.data?.pause_reason === 'scanner_phone_is_broker_contact' && settings.data?.scanner_phone) {
    const held = await db.from('broker_whatsapp_contacts').select('broker_id,source_url').eq('whatsapp_phone', settings.data.scanner_phone).like('source_url', 'https://%').limit(1).abortSignal(signal).maybeSingle();
    if (held.data?.broker_id) {
      const profile = await db.from('profiles').select('full_name').eq('id', held.data.broker_id).abortSignal(signal).maybeSingle();
      phoneConflict = { broker_id: held.data.broker_id, name: profile.data?.full_name ?? null, source: held.data.source_url ?? null };
    }
  }
  return { phone_conflict: phoneConflict, settings: settings.data, job: row, contact: contact.data, manual_replies: events.count ?? 0, overview: overview.data, queue_ahead: queueAhead, outstanding: !!busy.data, outstanding_until: outstandingUntil };
}