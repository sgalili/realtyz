import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { dispatchOnce } from './engagementJobs.ts';

Deno.test('scheduled Rita follow-up persists a pending draft and never contacts WhatsApp', async () => {
  let sends = 0;
  let saved: Record<string, unknown> = {};
  const original = globalThis.fetch;
  globalThis.fetch = async () => { sends++; return Response.json({ success: true }); };
  const query: any = { insert: () => query, select: () => query, single: async () => ({ data: { id: 'draft' } }),
    update: (values: Record<string, unknown>) => { saved = values; return query; }, eq: async () => ({ error: null }) };
  try {
    const result = await dispatchOnce({ from: () => query } as any, 'tour-feedback-followup', { dedupeKey: 'tour', phone: '972501234567', message: 'איך היה הסיור?' });
    assertEquals(result.kind, 'failed');
    assertEquals(saved.status, 'pending');
    assertEquals(sends, 0);
  } finally { globalThis.fetch = original; }
});

Deno.test('an existing unapproved draft is not mistaken for a previously sent message', async () => {
  const query: any = { insert: () => query, select: () => query, eq: () => query,
    single: async () => ({ error: { code: '23505' } }), maybeSingle: async () => ({ data: { status: 'pending' } }) };
  const result = await dispatchOnce({ from: () => query } as any, 'tour-feedback-followup', { dedupeKey: 'tour', phone: '972501234567', message: 'איך היה הסיור?' });
  assertEquals(result.kind, 'failed');
});