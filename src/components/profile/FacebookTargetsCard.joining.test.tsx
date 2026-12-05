import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ rows: [] as unknown[], notify: null as null | (() => void) }));
vi.mock('@/hooks/useWorkspace', () => ({ useActiveWorkspaceOwnerId: () => 'workspace-a' }));
vi.mock('@/hooks/useGroupQueueLive', () => ({ useGroupQueueLive: (_owner: string, callback: () => void) => { mocks.notify = callback; } }));
vi.mock('@/components/social/CloudGroupConnection', () => ({ CloudGroupConnection: () => null }));
vi.mock('@/components/social/GroupDiscoveryDialog', () => ({ GroupDiscoveryDialog: () => null }));
vi.mock('@/lib/facebookPageConnect', () => ({ callMetaPageConnect: vi.fn().mockResolvedValue({ bindings: [{ id: 'page-a', name: 'דף א' }, { id: 'page-b', name: 'דף ב' }] }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: () => Promise.resolve({}), from: () => {
 const query: Record<string, unknown> = {}; query.select = () => query; query.eq = () => query; query.order = () => Promise.resolve({data:mocks.rows,error:null}); return query;
} } }));
import { FacebookTargetsCard } from './FacebookTargetsCard';
const renderCard = () => {
 const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
 return render(<QueryClientProvider client={client}><FacebookTargetsCard /></QueryClientProvider>);
};
describe('cloud-confirmed membership', () => {
 beforeEach(() => { mocks.rows = [{id:'g',group_id:'fb:123',group_name:'בדיקה',join_status:'not_joined',pool_status:'waiting',is_selected:true,cloud_join_state:'processing'}]; });
 it('does not publish until cloud confirms joined and active', async () => {
  const view = renderCard();
  await waitFor(() => expect(screen.getByRole('tab', {name:'1 בהמתנה / 200'})).toBeInTheDocument());
  fireEvent.click(screen.getByRole('tab',{name:'1 בהמתנה / 200'}));
  expect(screen.getByLabelText('הצטרפות בתהליך')).toBeInTheDocument();
  mocks.rows = [{id:'g',group_id:'fb:123',group_name:'בדיקה',join_status:'joined',pool_status:'active',is_selected:true,cloud_join_state:'joined'}];
  await act(async () => mocks.notify?.());
  expect(screen.getByRole('tab',{name:'1 פעילות / 100'})).toBeInTheDocument();
  expect(screen.getByRole('tab',{name:'0 בהמתנה / 200'})).toBeInTheDocument();
  view.unmount();
 });
 it('displays the same associated group under every Facebook Page', async () => {
  mocks.rows = [
   {id:'a',group_id:'fb:123',group_name:'קבוצה משותפת',page_id:'page-a',join_status:'joined',pool_status:'active',is_selected:true},
   {id:'b',group_id:'fb:123',group_name:'קבוצה משותפת',page_id:'page-b',join_status:'joined',pool_status:'active',is_selected:true},
  ];
  const view = renderCard();
  await waitFor(() => expect(screen.getByRole('tab',{name:'2 פעילות / 100'})).toBeInTheDocument());
  expect(screen.getAllByText('קבוצה משותפת')).toHaveLength(2);
  expect(await screen.findByText('דף א')).toBeInTheDocument();
  expect(await screen.findByText('דף ב')).toBeInTheDocument();
  view.unmount();
 });
 it('approval pending remains outside active publishing', async () => {
  mocks.rows = [{id:'g',group_id:'fb:123',group_name:'בדיקה',join_status:'pending',pool_status:'waiting',is_selected:true,cloud_join_state:'requested'}];
  const view = renderCard();
  await waitFor(() => expect(screen.getByRole('tab',{name:'1 בהמתנה / 200'})).toBeInTheDocument());
  fireEvent.click(screen.getByRole('tab',{name:'1 בהמתנה / 200'}));
  expect(screen.getByLabelText('בקשה ממתינה לאישור')).toBeInTheDocument();
  expect(screen.getByRole('tab',{name:'0 פעילות / 100'})).toBeInTheDocument(); view.unmount();
 });
});
