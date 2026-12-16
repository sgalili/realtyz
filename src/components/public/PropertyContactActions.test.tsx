import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from '@/lib/router-compat';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), brokersOnly: true }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'test-user' } }) }));
vi.mock('@/hooks/usePlatformMode', () => ({ useBrokersOnly: () => mocks.brokersOnly }));
vi.mock('@/i18n/personalLanguage', () => ({ usePersonalLanguage: () => ({ gender: 'male', command: (v: string) => v }), localizeControlNode: (v: unknown) => v }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: mocks.invoke }, rpc: vi.fn() } }));
vi.mock('@/lib/propertyReferral', () => ({ propertyInquiryRef: () => null, personalPropertyLink: vi.fn() }));
vi.mock('./InquiryVerificationDialog', () => ({ default: () => null, inquiryDeviceId: () => 'test-device' }));
import PropertyContactActions, { type ContactOptions } from './PropertyContactActions';

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); mocks.brokersOnly = true; });
function setup(options: ContactOptions = { digital: true, phone: true, whatsapp: true }, props: { defaultAllActions?: boolean; shareOnly?: boolean } = {}) {
  mocks.invoke.mockResolvedValue({ data: { ok: true }, error: null });
  render(<MemoryRouter><PropertyContactActions listingId="listing-a" title="נכס בדיקה" options={options} showShare={false} {...props} /></MemoryRouter>);
}
describe('property inquiry submission', () => {
  it('shows all three inquiry routes by default and honors per-property hiding', () => {
    setup({});
    expect(screen.getByRole('button', { name: 'שיחת טלפון' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'שיחה בוואטסאפ' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'השארת פרטים' })).toBeTruthy();
    cleanup();
    setup({ phone: false });
    expect(screen.getByRole('button', { name: 'שיחת טלפון' })).toBeTruthy();
    cleanup();
    setup({ phone: false, manual_visibility: true });
    expect(screen.queryByRole('button', { name: 'שיחת טלפון' })).toBeNull();
    expect(screen.getByRole('button', { name: 'שיחה בוואטסאפ' })).toBeTruthy();
  });
  it('defaults expanded cards to all actions outside broker mode while preserving explicit hiding and share-only mode', () => {
    mocks.brokersOnly = false;
    setup({}, { defaultAllActions: true });
    expect(screen.getByRole('button', { name: 'שיחת טלפון' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'שיחה בוואטסאפ' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'השארת פרטים' })).toBeTruthy();
    cleanup();
    setup({ whatsapp: false, digital: false, manual_visibility: true }, { defaultAllActions: true });
    expect(screen.queryByRole('button', { name: 'שיחה בוואטסאפ' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'השארת פרטים' })).toBeNull();
    expect(screen.getByRole('button', { name: 'שיחת טלפון' })).toBeTruthy();
    cleanup();
    setup({}, { defaultAllActions: true, shareOnly: true });
    expect(screen.queryByRole('button', { name: 'שיחת טלפון' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'שיחה בוואטסאפ' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'השארת פרטים' })).toBeNull();
  });
  it('opens visitor-initiated WhatsApp immediately without submitting the lead form', () => {
    const open = vi.fn();
    vi.stubGlobal('open', open);
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'שיחה בוואטסאפ' }));
    expect(open).toHaveBeenCalledOnce();
    expect(open.mock.calls[0]?.[0]).toContain('https://wa.me/');
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
  it('requires name and phone and sends the selected property through the existing gate', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'השארת פרטים' }));
    expect(screen.getByRole('button', { name: 'שליחת פרטים' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/שם מלא/), { target: { value: 'ישראל ישראלי' } });
    fireEvent.change(screen.getByLabelText(/מספר טלפון/), { target: { value: '0501234567' } });
    fireEvent.submit(screen.getByLabelText(/שם מלא/).closest('form') as HTMLFormElement);
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('public-lead-gate', { body: expect.objectContaining({ listing_id: 'listing-a', action: 'register', intent: 'digital', name: 'ישראל ישראלי', phone: '050-1234567' }) }));
  });
  it('Rita callback requires full name and uses the verified callback gate', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'שיחת טלפון' }));
    expect(screen.getByRole('button', { name: 'חייגו אליי' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/מספר טלפון/), { target: { value: '0501234567' } });
    expect(screen.getByRole('button', { name: 'חייגו אליי' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/שם מלא/), { target: { value: 'ישראל ישראלי' } });
    fireEvent.click(screen.getByRole('button', { name: 'חייגו אליי' }));
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('public-lead-gate', { body: expect.objectContaining({ listing_id: 'listing-a', action: 'callback', intent: 'phone', name: 'ישראל ישראלי', form_answers: undefined }) }));
  });
});
