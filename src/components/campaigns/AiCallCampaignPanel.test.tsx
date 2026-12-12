import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AiCallCampaignPanel } from './AiCallCampaignPanel';

vi.mock('@/hooks/useCampaignFollowup', () => ({ useCampaignFollowup: () => ({ value: { mode: 'off', identity: 'self' }, change: vi.fn(), persist: vi.fn().mockResolvedValue({ mode: 'off', identity: 'self' }) }) }));
const mocks = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: () => mocks.call }));
vi.mock('@/lib/ritaVoice.functions', () => ({ startRitaCall: vi.fn() }));
vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: [], isError: false }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'user-a' } }) }));
vi.mock('@/hooks/useWorkspace', () => ({ useActiveWorkspaceOwnerId: () => 'workspace-a' }));
vi.mock('@/hooks/useCampaignPricing', () => ({ useCampaignPricing: () => ({ data: [{ action_key: 'ai_call_minute', label_he: 'שיחת AI', unit_he: 'דקה', price_agorot: 80 }] }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/components/whatsapp/WaAudiencePanel', () => ({ WaAudiencePanel: ({ onApply }: { onApply: (rows: unknown[]) => void }) => <>
  <button onClick={() => onApply([{ id: 'phone-a', name: 'ליד בדיקה', leadId: 'lead-a', city: null }])}>בחר ליד בדיקה</button>
  <button onClick={() => onApply([])}>נקה נמענים</button>
</> }));
vi.mock('@/components/ui/select', async () => {
  const React = await import('react');
  const Context = React.createContext({ value: '', onValueChange: (_value: string) => {} });
  return {
    Select: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: React.ReactNode }) => <Context.Provider value={{ value, onValueChange }}>{children}</Context.Provider>,
    SelectTrigger: ({ id }: { id: string }) => { const context = React.useContext(Context); return <select id={id} value={context.value} onChange={event => context.onValueChange(event.target.value)}><option value="">בחירת קול</option><option value="voice-a">ריטה</option></select>; },
    SelectContent: () => null, SelectItem: () => null, SelectValue: () => null,
  };
});

afterEach(cleanup);
beforeEach(() => { mocks.call.mockReset(); mocks.call.mockResolvedValue({ success: true }); });

async function pickRecipient() {
  fireEvent.click(screen.getByRole('button', { name: 'למי שולחים?' }));
  fireEvent.click(await screen.findByRole('button', { name: 'בחר ליד בדיקה' }));
}

async function configure() {
  render(<AiCallCampaignPanel />);
  fireEvent.change(screen.getByLabelText('בחירת קול לשיחה'), { target: { value: 'voice-a' } });
  await pickRecipient();
  fireEvent.change(screen.getByLabelText('נושא השיחה'), { target: { value: 'תיאום ביקור' } });
  fireEvent.change(screen.getByLabelText('הנקודות המרכזיות'), { target: { value: 'זמינות והעדפות' } });
  fireEvent.change(screen.getByLabelText('מטרת השיחה'), { target: { value: 'קביעת מועד' } });
  fireEvent.change(screen.getByLabelText('משך מרבי לכל שיחה בדקות'), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: 'שיגור שיחות' }));
}

it('keeps every later field hidden until at least one recipient is chosen', async () => {
  render(<AiCallCampaignPanel />);
  fireEvent.change(screen.getByLabelText('בחירת קול לשיחה'), { target: { value: 'voice-a' } });
  expect(screen.queryByLabelText('נושא השיחה')).toBeNull();
  expect(screen.queryByLabelText('הנקודות המרכזיות')).toBeNull();
  expect(screen.queryByLabelText('מטרת השיחה')).toBeNull();
  expect(screen.queryByLabelText('משך מרבי לכל שיחה בדקות')).toBeNull();
  expect(screen.queryByRole('button', { name: 'שיגור שיחות' })).toBeNull();
  await pickRecipient();
  expect(screen.getByLabelText('נושא השיחה')).toBeInTheDocument();
  expect(screen.getByLabelText('משך מרבי לכל שיחה בדקות')).toBeInTheDocument();
});

it('hides the later fields again after every recipient is removed', async () => {
  render(<AiCallCampaignPanel />);
  fireEvent.change(screen.getByLabelText('בחירת קול לשיחה'), { target: { value: 'voice-a' } });
  await pickRecipient();
  expect(screen.getByLabelText('נושא השיחה')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'למי שולחים? (1)' }));
  fireEvent.click(await screen.findByRole('button', { name: 'נקה נמענים' }));
  expect(screen.queryByLabelText('נושא השיחה')).toBeNull();
  expect(screen.queryByLabelText('הנקודות המרכזיות')).toBeNull();
  expect(screen.queryByLabelText('מטרת השיחה')).toBeNull();
  expect(screen.queryByLabelText('משך מרבי לכל שיחה בדקות')).toBeNull();
  expect(screen.queryByRole('button', { name: 'שיגור שיחות' })).toBeNull();
});

it('does not dial while preparing a campaign or before launch consent', async () => {
  await configure();
  expect(mocks.call).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'אישור וחיוג' })).toBeDisabled();
});

it('dispatches the exact lead, workspace, voice, topic and three-minute duration only after approval', async () => {
  await configure();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'אישור וחיוג' }));
  await waitFor(() => expect(mocks.call).toHaveBeenCalledExactlyOnceWith({ data: {
    lead_id: 'lead-a', workspace_owner_id: 'workspace-a', voice_id: 'voice-a', call_role: 'property_lead', source: 'ai_call_campaign', max_duration_seconds: 180,
    instructions: 'נושא השיחה: תיאום ביקור\nנקודות מרכזיות: זמינות והעדפות\nמטרת השיחה: קביעת מועד',
  } }));
});

it('does not automatically retry an uncertain provider failure', async () => {
  mocks.call.mockRejectedValue(new Error('provider timeout'));
  await configure();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'אישור וחיוג' }));
  await screen.findByRole('alert');
  expect(mocks.call).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'שיגור שיחות' })).toBeDisabled();
});
