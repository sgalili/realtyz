import { z } from 'zod';

export const brokerContactPreflightSchema = z.object({
  checked_at: z.string(),
  rows: z.array(z.object({
    user_id: z.string(), full_name: z.string().nullable(), phone: z.string().nullable(),
    listing_id: z.string().nullable(), source_url: z.string().nullable(),
    discovery_status: z.string().nullable(), discovery_source: z.string().nullable(), discovery_at: z.string().nullable(),
    inquiry_status: z.string().nullable(), inquiry_source: z.string().nullable(), inquiry_error: z.string().nullable(),
    inquiry_target: z.string().nullable(), inquiry_text: z.string().nullable(), inquiry_at: z.string().nullable(),
  })),
});
export type BrokerContactPreflightRow = z.infer<typeof brokerContactPreflightSchema>['rows'][number];
export const brokerContactReviewPageSize = 20;

export function discoveryMobile(value: string | null) {
  const digits = (value ?? '').replace(/\D/g, '');
  const local = digits.startsWith('972') ? `0${digits.slice(3)}` : digits;
  return /^05\d{8}$/.test(local) ? `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}` : null;
}

/** An absent HTML number never proves that the inquiry reply has no number. */
export function brokerContactReviewState(row: BrokerContactPreflightRow) {
  if (!row.source_url) return 'no_source';
  if (row.inquiry_source === row.source_url && row.inquiry_status === 'needs_manual' && row.inquiry_error === 'no_personal_number') return 'no_reply_number';
  if (row.inquiry_source === row.source_url && ['pending_source', 'reading_source', 'ready', 'sending', 'awaiting_reply'].includes(row.inquiry_status ?? '')) return 'active';
  if (row.discovery_source === row.source_url && row.discovery_status === 'not_found') return 'html_checked';
  return 'awaiting_approval';
}

export function brokerContactPreflightSummary(rows: BrokerContactPreflightRow[]) {
  return {
    total: rows.length,
    source: rows.filter(row => !!row.source_url).length,
    mobile: rows.filter(row => !!discoveryMobile(row.phone)).length,
    noSource: rows.filter(row => brokerContactReviewState(row) === 'no_source').length,
    noReplyNumber: rows.filter(row => brokerContactReviewState(row) === 'no_reply_number').length,
    htmlChecked: rows.filter(row => brokerContactReviewState(row) === 'html_checked').length,
  };
}