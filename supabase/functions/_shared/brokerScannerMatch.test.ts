import { describe, expect, it } from 'bun:test';
import { matchScannerReply, yad2ItemId, type ScannerMatchCandidate, type ScannerMatchReply } from './brokerScannerMatch';

const T0 = Date.parse('2026-12-20T10:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();
const job = (id: string, broker: string, over: Partial<ScannerMatchCandidate> = {}): ScannerMatchCandidate => ({
  id, broker_id: broker, status: 'awaiting_reply', provider_message_id: `msg-${id}`,
  source_url: `https://www.yad2.co.il/realestate/item/item${id}xx`, send_reserved_at: iso(T0), reply_deadline: iso(T0 + 600_000),
  name_hit: false, saved_phone: null, ...over,
});
const reply = (over: Partial<ScannerMatchReply> = {}): ScannerMatchReply => ({ quoted_id: null, text: 'העברנו את הפנייה שלך', event_at: T0 + 20_000, created_at: Date.now() - 600_000, phone: '972501111111', ...over });

describe('scanner reply matcher', () => {
  it('never takes the only pending request without evidence', () => {
    expect(matchScannerReply(reply(), [job('a', 'A')])).toEqual({ job_id: null, reason: 'unmatched_reply' });
  });
  it('matches by the broker name in the reply', () => {
    expect(matchScannerReply(reply(), [job('a', 'A', { name_hit: true })])).toEqual({ job_id: 'a', evidence: 'name' });
  });
  it('matches by the saved WhatsApp number in the reply', () => {
    expect(matchScannerReply(reply(), [job('a', 'A', { saved_phone: '972501111111' })])).toEqual({ job_id: 'a', evidence: 'phone' });
  });
  it('matches by quoted message id and by ad id', () => {
    expect(matchScannerReply(reply({ quoted_id: 'msg-a' }), [job('a', 'A'), job('b', 'B', { status: 'needs_manual' })])).toEqual({ job_id: 'a', evidence: 'request' });
    expect(yad2ItemId('https://www.yad2.co.il/realestate/item/itemaxx?x=1')).toBe('itemaxx');
    expect(matchScannerReply(reply({ text: 'פנייה למודעה itemaxx' }), [job('a', 'A')])).toEqual({ job_id: 'a', evidence: 'request' });
  });
  it('a late reply naming the previous broker is never given to the current request', () => {
    const previous = job('a', 'A', { status: 'needs_manual', send_reserved_at: iso(T0 - 900_000), reply_deadline: iso(T0 - 300_000), name_hit: true });
    const current = job('b', 'B');
    expect(matchScannerReply(reply(), [previous, current])).toEqual({ job_id: null, reason: 'late_reply' });
  });
  it('a reply after the request deadline is late', () => {
    expect(matchScannerReply(reply({ event_at: T0 + 700_000 }), [job('a', 'A', { name_hit: true })])).toEqual({ job_id: null, reason: 'late_reply' });
  });
  it('two named brokers are ambiguous; the saved number settles a shared name', () => {
    const a = job('a', 'A', { name_hit: true, send_reserved_at: iso(T0 - 900_000), status: 'completed' });
    const b = job('b', 'B', { name_hit: true });
    expect(matchScannerReply(reply(), [a, b])).toEqual({ job_id: null, reason: 'ambiguous_reply' });
    expect(matchScannerReply(reply(), [a, { ...b, saved_phone: '972501111111' }])).toEqual({ job_id: 'b', evidence: 'phone' });
  });
  it('name and number pointing to different brokers are ambiguous', () => {
    const a = job('a', 'A', { saved_phone: '972501111111', status: 'completed', send_reserved_at: iso(T0 - 900_000) });
    const b = job('b', 'B', { name_hit: true });
    expect(matchScannerReply(reply(), [a, b])).toEqual({ job_id: null, reason: 'ambiguous_reply' });
  });
  it('our request quoted but the reply names only someone else is ambiguous', () => {
    const a = job('a', 'A', { name_hit: true, status: 'completed', send_reserved_at: iso(T0 - 900_000) });
    expect(matchScannerReply(reply({ quoted_id: 'msg-b' }), [a, job('b', 'B')])).toEqual({ job_id: null, reason: 'ambiguous_reply' });
  });
  it('waits while the matching request is still committing its send', () => {
    const r = reply({ created_at: Date.now() - 1000 });
    expect(matchScannerReply(r, [job('a', 'A', { status: 'sending', provider_message_id: null, name_hit: true })])).toEqual({ job_id: null, reason: 'wait_for_send' });
    expect(matchScannerReply(r, [job('a', 'A', { status: 'sending', provider_message_id: null })])).toEqual({ job_id: null, reason: 'wait_for_send' });
  });
  it('ignores requests sent after the reply or long before it', () => {
    expect(matchScannerReply(reply(), [job('a', 'A', { name_hit: true, send_reserved_at: iso(T0 + 60_000) })])).toEqual({ job_id: null, reason: 'unmatched_reply' });
    expect(matchScannerReply(reply(), [job('a', 'A', { name_hit: true, send_reserved_at: iso(T0 - 7 * 3600_000) })])).toEqual({ job_id: null, reason: 'unmatched_reply' });
  });
});
