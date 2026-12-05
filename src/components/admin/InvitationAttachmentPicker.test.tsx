import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { InvitationAttachmentPicker } from './InvitationAttachmentPicker';
const files = [{ id: 'broker-summary', file_name: 'summary.pdf', summary_role: 'broker', size_bytes: 10, created_at: '2026-12-05' }];
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => ({ select: () => ({ order: () => ({ limit: async () => ({ data: files, error: null }) }) }) }) } }));
afterEach(cleanup);
function mount(value: string | null, autoSelectSummary = false) {
  const onChange = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><InvitationAttachmentPicker value={value} onChange={onChange} recipientRole="broker" autoSelectSummary={autoSelectSummary} /></QueryClientProvider>);
  return { onChange, client };
}
it('never auto-attaches the available broker summary to a default WhatsApp message', async () => {
  const { onChange, client } = mount(null);
  await waitFor(() => expect(client.getQueryData(['invitation-attachments'])).toEqual(files));
  expect(onChange).not.toHaveBeenCalled();
});
it('preserves the explicitly selected file until the user removes it', async () => {
  const { onChange, client } = mount('broker-summary');
  await waitFor(() => expect(client.getQueryData(['invitation-attachments'])).toEqual(files));
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'הסרת הקובץ המצורף' }));
  expect(onChange).toHaveBeenCalledWith(null);
});
it('preserves email-only explicit summary auto-selection', async () => {
  const { onChange } = mount(null, true);
  await waitFor(() => expect(onChange).toHaveBeenCalledWith('broker-summary'));
});