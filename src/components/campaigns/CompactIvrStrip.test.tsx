import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CompactIvrStrip, ivrReadyFor } from './CompactIvrStrip';

const READY_EVENT = 'toraff:wa-ivr-ready';

const h = vi.hoisted(() => {
  const chain: Record<string, unknown> = {
    select: () => chain, eq: () => chain, order: () => chain, limit: () => chain,
    then: (onFulfilled: (value: { data: unknown[]; error: null }) => unknown) => Promise.resolve({ data: [], error: null }).then(onFulfilled),
  };
  return { chain, rows: [] as Array<{ id: string; label: string; file: File; createdAt: number }> };
});

vi.mock('@tanstack/react-start', () => ({ useServerFn: () => vi.fn(async () => []) }));
vi.mock('@/hooks/useWorkspace', () => ({ useActiveWorkspaceOwnerId: () => 'workspace-a' }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'user-a' } }) }));
vi.mock('@/lib/elevenLabsVoices.functions', () => ({ listElevenLabsAccountVoices: vi.fn(), deleteOwnVoiceClone: vi.fn() }));
vi.mock('@/components/voice/AddVoiceDialog', () => ({ AddVoiceDialog: () => null }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/audiblePlayback', () => ({ audibleAudio: () => ({ play: async () => {}, pause: () => {}, onended: null }) }));
vi.mock('@/lib/savedRecordings', () => ({
  loadSavedRecordings: async () => h.rows,
  saveRecording: vi.fn(async () => {}),
  deleteSavedRecording: vi.fn(async () => {}),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: () => h.chain, auth: { getSession: async () => ({ data: { session: null } }) } },
}));

/** Every readiness signal the strip emits, in order: it drives when the "למי שולחים?" menu opens. */
function trackReadiness() {
  const seen: boolean[] = [];
  const listener = (event: Event) => seen.push((event as CustomEvent<boolean>).detail);
  window.addEventListener(READY_EVENT, listener);
  return { seen, last: () => seen[seen.length - 1], stop: () => window.removeEventListener(READY_EVENT, listener) };
}

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><CompactIvrStrip /></QueryClientProvider>);
}

beforeEach(() => {
  h.rows = [];
  vi.stubGlobal('URL', Object.assign(Object.create(URL), URL, {
    createObjectURL: vi.fn(() => 'blob:test'),
    revokeObjectURL: vi.fn(),
  }));
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('opens the recipient menu only while a saved recording is chosen', async () => {
  h.rows = [{ id: 'rec-1', label: 'הקלטה ישנה', file: new File(['audio'], 'old.mp3', { type: 'audio/mpeg' }), createdAt: Date.now() }];
  const ready = trackReadiness();
  mount();
  const row = await screen.findByRole('button', { name: /^הקלטה ישנה/ });
  expect(ready.last()).toBe(false);

  fireEvent.click(row);
  await waitFor(() => expect(ready.last()).toBe(true));

  fireEvent.click(screen.getByRole('button', { name: /^הקלטה ישנה/ }));
  await waitFor(() => expect(ready.last()).toBe(false));
  ready.stop();
});

it('needs narration text in a chosen voice before the recipient menu opens', () => {
  expect(ivrReadyFor('voice', '', 'שלום, מצאתי נכס', null)).toBe(false);
  expect(ivrReadyFor('voice', 'voice-1', '', null)).toBe(false);
  expect(ivrReadyFor('voice', 'voice-1', '   ', null)).toBe(false);
  expect(ivrReadyFor('voice', 'voice-1', 'שלום, מצאתי נכס', null)).toBe(true);
  expect(ivrReadyFor('record', '', '', null)).toBe(false);
});

it('does not reuse Rita text or a previous recording while personal cloning is selected', () => {
  expect(ivrReadyFor('clone', 'rita', 'שלום, זו הודעה', 'rec-1')).toBe(false);
  expect(ivrReadyFor('voice', 'rita', 'שלום, זו הודעה', null)).toBe(true);
});
