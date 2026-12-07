import { afterEach, expect, it } from 'vitest';
import { dashboardNavigationState } from './returnNav';
afterEach(() => window.history.replaceState({},'', '/'));
it('retains the dashboard history entry for an exact hero return', () => {
  window.history.replaceState({__TSR_index:7},'', '/dashboard?section=matches');
  expect(dashboardNavigationState({leadId:'one'},'/lead-crm/one')).toMatchObject({returnTo:'/dashboard?section=matches',returnHistoryIndex:7,leadId:'one'});
});
it('does not create return markers for dashboard-only view changes', () => {
  window.history.replaceState({__TSR_index:7},'', '/dashboard');
  expect(dashboardNavigationState(undefined,'?section=matches')).toBeUndefined();
});
it('remembers internal category origins but not direct sidebar entry', () => {
  window.history.replaceState({},'', '/command-center?tab=leads');
  expect(dashboardNavigationState(undefined,'/clients/buyers')).toMatchObject({ returnTo:'/command-center?tab=leads' });
  expect(dashboardNavigationState({ sidebarDirect:true },'/clients/buyers')).toEqual({ sidebarDirect:true });
});