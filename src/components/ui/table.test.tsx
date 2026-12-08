import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell, rewardColumnSortable, lockedColumnOrder } from './table';
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'table-user' } }) }));
vi.mock('@/hooks/useWorkspace', () => ({ useWorkspace: () => ({ activeWorkspaceId: 'table-workspace' }) }));
vi.mock('./dropdown-menu', () => ({
  DropdownMenu: ({ children }: any) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: any) => children,
  DropdownMenuContent: ({ children }: any) => <div>{children}</div>,
  DropdownMenuCheckboxItem: ({ children }: any) => <span>{children}</span>,
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuItem: ({ children, onSelect }: any) => <button onClick={onSelect}>{children}</button>,
}));
afterEach(() => { cleanup(); localStorage.clear(); });
describe('shared column controls', () => {
  it('blocks both reward terminology variants while retaining price sorting', () => {
    expect(rewardColumnSortable('תגמולים')).toBe(false);
    expect(rewardColumnSortable('תמלוגים')).toBe(false);
    expect(rewardColumnSortable('מחיר')).toBe(true);
  });
  it('shows grips without hovering and resets only order to system defaults', () => {
    const key = `table-columns:v1:table-user:table-workspace:${window.location.pathname}:שם|מחיר|עיר`;
    localStorage.setItem(key, JSON.stringify({ order: [2, 1, 0], hidden: [1], sort: { index: 2, descending: true } }));
    render(<Table><TableHeader><TableRow><TableHead>שם</TableHead><TableHead>מחיר</TableHead><TableHead>עיר</TableHead></TableRow></TableHeader><TableBody><TableRow><TableCell>נכס</TableCell><TableCell>100</TableCell><TableCell>חיפה</TableCell></TableRow></TableBody></Table>);
    expect(screen.getAllByRole('columnheader')[0].textContent).toBe('עיר');
    expect(screen.getByRole('button', { name: 'הזזת עמודת שם' }).className).not.toContain('opacity-0');
    fireEvent.click(screen.getByRole('button', { name: 'איפוס סדר עמודות' }));
    expect(screen.getAllByRole('columnheader').map(el => el.textContent)).toEqual(['שם', 'עיר']);
    expect(JSON.parse(localStorage.getItem(key) || '{}')).toEqual({ order: [0, 1, 2], hidden: [1], sort: { index: 2, descending: true } });
  });
  it('keeps the selection and final controls columns fixed even with old saved ordering', () => {
    expect(lockedColumnOrder([3,2,1,0],4,[0,3])).toEqual([0,2,1,3]);
    render(<Table><TableHeader><TableRow><TableHead data-locked-column><input aria-label="בחירה" type="checkbox" /></TableHead><TableHead>שם</TableHead><TableHead>עיר</TableHead><TableHead data-locked-column data-column-controls /></TableRow></TableHeader><TableBody><TableRow><TableCell>בחר</TableCell><TableCell>נכס</TableCell><TableCell>חיפה</TableCell><TableCell /></TableRow></TableBody></Table>);
    const headers = screen.getAllByRole('columnheader');
    expect(headers[0]?.textContent).not.toContain('הזזת');
    expect(headers[3]?.querySelector('[aria-label="התאמת עמודות"]')).not.toBeNull();
    expect(screen.getAllByRole('button',{name:/הזזת עמודת/})).toHaveLength(2);
  });
});