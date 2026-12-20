import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useBulkListingActions } from './BulkListingMoreActions';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ isSuperAdmin: true }) }));
vi.mock('@/hooks/useDemoMode', () => ({ useDemoMode: () => ({ isDemoMode: false }) }));
vi.mock('@/hooks/useListingFavorites', () => ({ useListingFavorites: () => ({ favoriteIds: new Set<string>(), toggleFavorite: vi.fn() }) }));
vi.mock('@/lib/router-compat', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/components/demo/DemoViewBar', () => ({ useDemoViewStatus: () => ({ type: null, loading: false }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

const rotationResult = { listings: 1, projects: 0, apartments: 0, total: 1 };
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;

describe('bulk property actions in one menu', () => {
  beforeEach(() => vi.clearAllMocks());

  it('holds every action, with Excel export named ייצוא לאקסל and statuses fitted to the deal', () => {
    const { result } = renderHook(() => useBulkListingActions(['p1'], 'rent'), { wrapper });
    expect(result.current.map(a => a.label)).toEqual(['קמפיין לנבחרים', 'סטטוס הנכס', 'הוספה למועדפים', 'העברת 2 תמונות לסוף', 'ייצוא לאקסל']);
    const statuses = result.current.find(a => a.key === 'status')!.sub!.map(a => a.label);
    expect(statuses).toContain('הושכר');
    expect(statuses).not.toContain('נמכר');
  });

  it('moves the first 2 photos once per selected property and ignores a second run while busy', async () => {
    const first = deferred<{ data: typeof rotationResult; error: null }>();
    const second = deferred<{ data: typeof rotationResult; error: null }>();
    mocks.rpc.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
    const { result } = renderHook(() => useBulkListingActions(['p1', 'p2']), { wrapper });
    const photos = result.current.find(a => a.key === 'photos')!;
    let done: Promise<void> | void;
    await act(async () => { done = photos.run(); void photos.run(); });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    await act(async () => { first.resolve({ data: rotationResult, error: null }); await first.promise; });
    await act(async () => { second.resolve({ data: rotationResult, error: null }); await done; });
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });
});
