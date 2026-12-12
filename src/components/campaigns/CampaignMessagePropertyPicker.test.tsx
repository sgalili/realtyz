import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CampaignMessagePropertyPicker } from './CampaignMessagePropertyPicker';
import type { CampaignMessageProperty } from '@/lib/campaignMessageProperty';

const scope = vi.hoisted(() => ({ workspace: 'workspace-a' }));
vi.mock('@/hooks/useWorkspace', () => ({ useActiveWorkspaceOwnerId: () => scope.workspace }));
vi.mock('@/hooks/useAppMode', () => ({ useAppMode: () => ({ isPartnerMode: false }) }));
vi.mock('@/hooks/useAffiliateLicense', () => ({ useAffiliateLicense: () => ({ level4Unlocked: false }) }));
vi.mock('./CampaignPropertyIntake', () => ({ CampaignPropertyIntake: () => null }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

afterEach(() => { cleanup(); scope.workspace = 'workspace-a'; });

it('does not reset the campaign when the parent creates a new change callback', () => {
  let resets = 0;
  function Campaign() {
    const [draft, setDraft] = useState<{ property: CampaignMessageProperty | null }>({ property: null });
    const [revision, setRevision] = useState(0);
    return <>
      <button onClick={() => setRevision(value => value + 1)}>edit</button>
      <span>{revision}</span>
      <CampaignMessagePropertyPicker value={draft.property} onChange={property => {
        resets++;
        if (resets > 8) throw new Error('Repeated campaign reset');
        setDraft({ property });
      }} />
    </>;
  }
  render(<Campaign />);
  expect(resets).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: 'edit' }));
  expect(resets).toBe(1);
});

it('still clears the property once when the authorized workspace changes', () => {
  const first = vi.fn();
  const latest = vi.fn();
  const view = render(<CampaignMessagePropertyPicker value={null} onChange={first} />);
  expect(first).toHaveBeenCalledExactlyOnceWith(null);
  view.rerender(<CampaignMessagePropertyPicker value={null} onChange={latest} />);
  expect(latest).not.toHaveBeenCalled();
  scope.workspace = 'workspace-b';
  view.rerender(<CampaignMessagePropertyPicker value={null} onChange={latest} />);
  expect(latest).toHaveBeenCalledExactlyOnceWith(null);
});