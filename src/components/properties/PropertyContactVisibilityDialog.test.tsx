import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ update: vi.fn(), eq: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: vi.fn(() => ({ update: mocks.update })) } }));
vi.mock('@/i18n/personalLanguage', () => ({ usePersonalLanguage: () => ({ gender: 'male', command: (value: string) => value }), localizeControlNode: (value: unknown) => value }));
import { PropertyContactVisibilityDialog } from './PropertyContactVisibilityDialog';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('per-property inquiry visibility', () => {
  it('saves only the authorized listing workspace and preserves screening configuration', async () => {
    const finalEq = vi.fn(async () => ({ error: null }));
    mocks.update.mockReturnValue({ eq: mocks.eq });
    mocks.eq.mockReturnValueOnce({ eq: finalEq });
    render(<PropertyContactVisibilityDialog listingId="listing-1" workspaceOwnerId="workspace-1" options={{ questions: ['תקציב?'] }} open onOpenChange={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('שיחת טלפון'));
    fireEvent.click(screen.getByRole('button', { name: 'שמירת הכפתורים' }));
    await waitFor(() => expect(finalEq).toHaveBeenCalledWith('workspace_owner_id', 'workspace-1'));
    expect(mocks.update).toHaveBeenCalledWith({ contact_options: { questions: ['תקציב?'], phone: false, whatsapp: true, digital: true, manual_visibility: true } });
    expect(mocks.eq).toHaveBeenCalledWith('id', 'listing-1');
  });
});
