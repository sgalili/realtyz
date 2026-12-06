import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyCustomTemplateStatus, deliverTemplateApprovalNotices } from '../../supabase/functions/_shared/templateApprovalDelivery';
const owner = '12345678-1234-1234-1234-1234567890ab';
const name = 'toraff_campaign_123456781234123412341234567890ab_abcdef123456';
function fixture(window = true, claim: unknown = { claimed: true }) {
  const writes: { table: string; values: Record<string, any> }[] = [];
  const predicates: { table: string; column: string; value: unknown }[] = [];
  const admin = {
    rpc: vi.fn(async (key: string) => ({ data: key === 'template_approval_service_window' ? window : claim, error: null })),
    from: (table: string) => {
      let write = false;
      const query: any = {
        select: () => query, in: () => query, or: () => query, order: () => query, limit: () => query,
        eq: (column: string, value: unknown) => { predicates.push({ table, column, value }); return query; },
        update: (values: Record<string, any>) => { writes.push({ table, values }); write = true; return query; },
        maybeSingle: () => Promise.resolve({ data: table === 'profiles' ? { phone: '0526666666', gender: 'female' } : table === 'wa_providers' ? { config: { phone_number_id: '123456', waba_id: '987654' } } : { status: 'APPROVED' }, error: null }),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(resolve({ data: !write && table === 'notifications' ? [{ id: 'notice', user_id: owner, delivery_result: { template_name: name, whatsapp_status: 'pending' } }] : null, error: null })),
      }; return query;
    },
  }; return { admin, writes, predicates };
}
afterEach(() => vi.unstubAllGlobals());
describe('durable template approval delivery', () => {
  it('defers cold alerts without sending and checks the exact official recipient line', async () => {
    const { admin, writes } = fixture(false); const send = vi.fn(); vi.stubGlobal('fetch', send);
    await deliverTemplateApprovalNotices(admin, 'https://example.test', 'test-service', owner);
    expect(send).not.toHaveBeenCalled();
    expect(admin.rpc).toHaveBeenCalledWith('template_approval_service_window', { _phone: '972526666666', _phone_number_id: '123456' });
    expect(writes.some(row => row.values['delivery_result']?.whatsapp_status === 'blocked_service_window')).toBe(true);
  });
  it('records accepted Meta ids without claiming recipient delivery', async () => {
    const { admin, writes } = fixture(); const send = vi.fn(async () => Response.json({ success: true, message_id: 'wamid.notice' })); vi.stubGlobal('fetch', send);
    await deliverTemplateApprovalNotices(admin, 'https://example.test', 'test-service', owner);
    expect(send).toHaveBeenCalledTimes(1);
    const call = send.mock.calls[0] as unknown as [string, RequestInit] | undefined;
    if (!call) throw new Error('expected a send');
    const body = JSON.parse(String(call[1].body));
    expect(body.force_official).toBe(true); expect(body.tenant_id).toBe(owner);
    expect(writes.some(row => row.table === 'rita_ordered_whatsapp_sends' && row.values['provider_message_id'] === 'wamid.notice')).toBe(true);
    expect(writes.some(row => row.table === 'notifications' && row.values['delivery_result']?.message_id === 'wamid.notice' && !('delivered' in row.values))).toBe(true);
  });
  it('reads an already accepted ledger claim without replaying the WhatsApp send', async () => {
    const { admin, writes } = fixture(true, { claimed: false, status: 'accepted', provider_message_id: 'wamid.old' }); const send = vi.fn(); vi.stubGlobal('fetch', send);
    await deliverTemplateApprovalNotices(admin, 'https://example.test', 'test-service', owner);
    expect(send).not.toHaveBeenCalled(); expect(writes.some(row => row.values['delivery_result']?.message_id === 'wamid.old')).toBe(true);
  });
  it('leaves uncertain delivery for review, not automatic resend', async () => {
    const { admin, writes } = fixture(); vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network timeout'); }));
    await deliverTemplateApprovalNotices(admin, 'https://example.test', 'test-service', owner);
    expect(writes.some(row => row.values['delivery_result']?.whatsapp_status === 'review_required')).toBe(true);
  });
  it('accepts a signed status only for its embedded owner and matching WABA', async () => {
    const { admin, writes, predicates } = fixture();
    await applyCustomTemplateStatus(admin, 'wrong', { message_template_name: name, event: 'APPROVED' }, '987654'); expect(writes).toHaveLength(0);
    await applyCustomTemplateStatus(admin, '987654', { message_template_name: name, message_template_language: 'he', event: 'APPROVED' }, '987654');
    expect(writes.some(row => row.table === 'wa_message_templates' && row.values['status'] === 'APPROVED')).toBe(true);
    expect(predicates).toContainEqual({table:'wa_message_templates',column:'owner_user_id',value:owner});
    expect(predicates).toContainEqual({table:'wa_message_templates',column:'language',value:'he'});
  });
});
