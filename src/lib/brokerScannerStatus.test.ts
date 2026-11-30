import { afterEach, expect, it, vi } from 'vitest';
import { readBrokerScannerStatus } from '../../supabase/functions/_shared/brokerScannerStatus';

afterEach(() => vi.useRealTimers());
function database({ job = null as any, failure = '' } = {}) {
  const reads: Array<{ table: string; filters: Array<unknown[]> }> = [];
  let aborted = 0;
  const query = (table: string) => {
    let columns = '', signal: AbortSignal | undefined;
    const filters: Array<unknown[]> = [];
    const q: any = {
      select: (value: string) => { columns = value; return q; },
      eq: (...args: unknown[]) => { filters.push(args); return q; },
      order: () => q, limit: () => q, in: () => q, or: () => q,
      abortSignal: (value: AbortSignal) => { signal = value; return q; },
      maybeSingle: () => q,
      then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => {
        reads.push({ table, filters });
        const result = table === 'broker_wa_scanner_settings' ? { data: { enabled: true, day_attempts: 3 }, error: null }
          : table === 'broker_wa_scanner_jobs' ? { data: columns.startsWith('id,status') ? job : null, count: 2, error: null }
          : table === 'broker_wa_scanner_events' ? { count: 252, error: null }
          : table === 'broker_whatsapp_contacts' ? { data: { whatsapp_phone: '972500000000' }, error: null }
          : { data: { done: 607, total: 700 }, error: null };
        const timer = setTimeout(() => resolve(table === failure ? { error: { message: 'connection reset' } } : result), 20);
        signal?.addEventListener('abort', () => { clearTimeout(timer); aborted++; reject(new Error('aborted')); }, { once: true });
      },
    };
    return q;
  };
  return { from: query, rpc: query, reads, aborted: () => aborted };
}
it('completes the four independent global reads in one read interval', async () => {
  vi.useFakeTimers(); const db = database(); let result: any;
  const work = readBrokerScannerStatus(db, undefined, new AbortController().signal).then(value => { result = value; });
  await vi.advanceTimersByTimeAsync(20);
  expect(result).toMatchObject({ manual_replies: 252, overview: { done: 607, total: 700 }, settings: { day_attempts: 3 } });
  expect(db.reads).toHaveLength(4); await work;
});
it('keeps broker contact scope and runs only the dependent queue read afterwards', async () => {
  vi.useFakeTimers(); const db = database({ job: { id: 'job', status: 'ready', queue_priority: 1, created_at: '2026-11-30' } });
  const work = readBrokerScannerStatus(db, 'broker', new AbortController().signal);
  await vi.advanceTimersByTimeAsync(40);
  expect(await work).toMatchObject({ queue_ahead: 2, job: { id: 'job' } });
  expect(db.reads.find(row => row.table === 'broker_whatsapp_contacts')?.filters).toEqual([['broker_id', 'broker'], ['workspace_owner_id', 'broker']]);
  expect(db.reads.some(row => row.table === 'get_broker_discovery_overview')).toBe(false);
});
it('does not convert a failed read into an empty successful snapshot', async () => {
  vi.useFakeTimers(); const db = database({ failure: 'broker_wa_scanner_settings' });
  const work = readBrokerScannerStatus(db, undefined, new AbortController().signal).catch(error => error);
  await vi.advanceTimersByTimeAsync(20);
  expect(await work).toMatchObject({ message: 'scanner_settings_read_failed', cause: { message: 'connection reset' } });
});
it('cancels all pending global reads when the request deadline aborts', async () => {
  vi.useFakeTimers(); const db = database(); const controller = new AbortController();
  const work = readBrokerScannerStatus(db, undefined, controller.signal).catch(error => error);
  await vi.advanceTimersByTimeAsync(0); controller.abort();
  expect(await work).toMatchObject({ message: 'aborted' }); expect(db.aborted()).toBe(4);
});