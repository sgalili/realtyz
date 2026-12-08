import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
const state = vi.hoisted(() => ({ queries: [] as any[], leads: [] as any[], demos: [] as any[] }));
vi.mock('@/lib/router-compat', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/hooks/useWorkspace', () => ({ useActiveWorkspaceOwnerId: () => 'workspace-a' }));
vi.mock('@/components/contacts/ContactAvatar', () => ({ ContactAvatar: () => null }));
vi.mock('@tanstack/react-query', () => ({ useQuery: (options: any) => {
  state.queries.push(options);
  return { data: options.queryKey[0] === 'tasks-incoming-leads' ? state.leads : state.demos, isLoading: false };
} }));
const db = vi.hoisted(() => {
  const chain: any = {};
  for (const method of ['select', 'eq', 'gte', 'order', 'or']) chain[method] = vi.fn(() => chain);
  chain.limit = vi.fn(async () => ({ data: [], error: null }));
  chain.range = vi.fn(async () => ({ data: [], error: null }));
  return { from: vi.fn(() => chain), chain };
});
vi.mock('@/integrations/supabase/client', () => ({ supabase: db }));
import { IncomingLeadsPanel } from './IncomingLeadsPanel';
afterEach(() => { cleanup(); state.queries = []; state.leads = []; state.demos = []; vi.clearAllMocks(); });
const props = { month: new Date(2026, 0, 1), onMonthChange: vi.fn(), openDay: '2026-1-2', onOpenDay: vi.fn() };
describe('incoming calendar and source dates', () => {
  it('keeps unknown-date leads visible in the undated section without showing import created_at', () => {
    state.leads = [{ id: 'a', full_name: 'Unknown source', created_at: '1999-01-01', received_at: null }];
    render(<IncomingLeadsPanel {...props} mode="leads" view="calendar" />);
    expect(screen.getByRole('region', { name: 'ללא תאריך קבלה' }).textContent).toContain('Unknown source');
    expect(document.body.textContent).not.toContain('1999');
  });
  it('reuses lead cards in list and calendar with an absolute source date only', () => {
    state.leads = [{ id: 'a', full_name: 'Source lead', created_at: '1999-01-01', received_at: '2026-01-02T12:00:00', received_at_has_time: false }];
    const result = render(<IncomingLeadsPanel {...props} mode="leads" view="list" />);
    expect(screen.getByText('02.01.2026')).toBeTruthy();
    result.rerender(<IncomingLeadsPanel {...props} mode="leads" view="calendar" />);
    expect(screen.getByText('02.01.2026')).toBeTruthy();
    expect(document.body.textContent).not.toContain('1999');
  });
  it('renders existing demo cards in the preferred day calendar', () => {
    state.demos = [{ id: 'd', first_name: 'Demo contact', preferred_at: '2026-01-02T12:00:00', created_at: '1999-01-01' }];
    render(<IncomingLeadsPanel {...props} mode="demos" view="calendar" />);
    expect(screen.getByText('Demo contact').closest('li')).not.toBeNull();
  });
  it('selects both received fields but retains workspace and created_at 30-day query scope', async () => {
    render(<IncomingLeadsPanel {...props} mode="leads" view="list" />);
    const query = state.queries.find(query => query.queryKey[0] === 'tasks-incoming-leads');
    expect(query.queryKey).toEqual(['tasks-incoming-leads', 'workspace-a']);
    await query.queryFn();
    expect(db.chain.select).toHaveBeenCalledWith(expect.stringContaining('received_at, received_at_has_time'));
    expect(db.chain.eq).toHaveBeenCalledWith('workspace_owner_id', 'workspace-a');
    expect(db.chain.gte).toHaveBeenCalledWith('created_at', expect.any(String));
  });
});
