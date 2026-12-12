import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { personalWaRecipientKey } from '@/lib/personalWhatsAppEntryPolicy';
import { personalWaGroupsStorageKey, readSavedPersonalWaGroups, usePersonalWaGroups, type PersonalWaGroup } from './usePersonalWaGroups';

const rows = [{ id: '123@g.us', name: 'קבוצה שמורה' }];
const key = personalWaGroupsStorageKey('owner', 'owner', '100');
function setup(read = vi.fn(async () => rows), backgroundSync = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const mount = () => renderHook(() => usePersonalWaGroups({ workspace: 'owner', user: 'owner', instance: '100', enabled: true, read, backgroundSync }), { wrapper });
  return { client, mount, read };
}
beforeEach(() => localStorage.clear());
describe('persistent personal WhatsApp group list', () => {
  it('preserves synced group images and archive state in device storage', () => {
    const complete = [{ id: '123@g.us', name: 'קבוצה שמורה', photo: 'https://images.example/group.jpg', archived: true }];
    localStorage.setItem(key, JSON.stringify(complete));
    expect(readSavedPersonalWaGroups(localStorage, key)).toEqual(complete);
  });
  it('hydrates a pre-existing empty query without fetching again', async () => {
    localStorage.setItem(key, JSON.stringify(rows));
    const { client, mount, read } = setup();
    client.getQueryCache().build(client, { queryKey: personalWaRecipientKey('groups', 'owner', 'owner', '100') });
    const { result } = mount();
    await waitFor(() => expect(result.current.data).toEqual(rows));
    expect(result.current.isLoading).toBe(false); expect(read).not.toHaveBeenCalled();
  });
  it('retains data after closing and after returning with a new query client', async () => {
    localStorage.setItem(key, JSON.stringify(rows));
    const first = setup(); const mounted = first.mount();
    await waitFor(() => expect(mounted.result.current.data).toEqual(rows)); mounted.unmount();
    const next = setup(); const second = next.mount();
    await waitFor(() => expect(second.result.current.data).toEqual(rows)); expect(next.read).not.toHaveBeenCalled();
  });
  it('keeps the visible list while refreshing and persists a changed result', async () => {
    localStorage.setItem(key, JSON.stringify(rows));
    let resolve: ((rows: PersonalWaGroup[]) => void) | undefined;
    const read = vi.fn(() => new Promise<PersonalWaGroup[]>(done => { resolve = done; }));
    const { mount } = setup(read); const { result } = mount();
    await waitFor(() => expect(result.current.data).toEqual(rows));
    let refresh: Promise<unknown> | undefined;
    act(() => { refresh = result.current.refetch(); });
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    expect(result.current.data).toEqual(rows); expect(result.current.isLoading).toBe(false);
    const next = [{ id: '456@g.us', name: 'קבוצה חדשה' }];
    await act(async () => { resolve?.(next); await refresh; });
    await waitFor(() => expect(result.current.data).toEqual(next)); expect(readSavedPersonalWaGroups(localStorage, key)).toEqual(next);
  });
  it('keeps cached groups visible while quietly synchronizing on return', async () => {
    localStorage.setItem(key, JSON.stringify(rows));
    let resolve: ((rows: PersonalWaGroup[]) => void) | undefined;
    const read = vi.fn(() => new Promise<PersonalWaGroup[]>(done => { resolve = done; }));
    const { mount } = setup(read, true); const { result } = mount();
    await waitFor(() => expect(result.current.data).toEqual(rows));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    expect(result.current.isLoading).toBe(false);
    const next = [{ id: '456@g.us', name: 'קבוצה שסונכרנה' }];
    await act(async () => { resolve?.(next); });
    await waitFor(() => expect(result.current.data).toEqual(next));
    expect(readSavedPersonalWaGroups(localStorage, key)).toEqual(next);
  });
  it('persists an empty result rather than resurrecting removed groups', async () => {
    localStorage.setItem(key, '[]');
    const { mount, read } = setup(); const { result } = mount();
    await waitFor(() => expect(result.current.data).toEqual([])); expect(read).not.toHaveBeenCalled();
  });
  it('fetches once when no saved list exists', async () => {
    const { mount, read } = setup(); const { result } = mount();
    await waitFor(() => expect(result.current.data).toEqual(rows));
    expect(read).toHaveBeenCalledTimes(1); expect(readSavedPersonalWaGroups(localStorage, key)).toEqual(rows);
  });
  it('reflects an actual saved-list change without a network read', async () => {
    localStorage.setItem(key, JSON.stringify(rows));
    const { mount, read } = setup(); const { result } = mount();
    await waitFor(() => expect(result.current.data).toEqual(rows));
    act(() => { localStorage.setItem(key, '[]'); window.dispatchEvent(new StorageEvent('storage', { key, storageArea: localStorage, newValue: '[]' })); });
    await waitFor(() => expect(result.current.data).toEqual([])); expect(read).not.toHaveBeenCalled();
  });
  it('isolates saved lists by user, workspace and instance', () => {
    localStorage.setItem(key, JSON.stringify(rows));
    for (const scope of [['other', 'owner', '100'], ['owner', 'other', '100'], ['owner', 'owner', '200']] as const) expect(readSavedPersonalWaGroups(localStorage, personalWaGroupsStorageKey(scope[0], scope[1], scope[2]))).toBeUndefined();
  });
});