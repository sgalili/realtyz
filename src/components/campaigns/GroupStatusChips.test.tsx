import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('@/lib/openExternal', () => ({ openExternal: mocks.open }));
vi.mock('@/hooks/useFbGroupMeta', () => ({
  useFbGroupMeta: () => ({}), localQueueGroupNames: () => ({}), groupKeyFrom: (g: string) => g.replace(/^ext:/, ''),
}));
import { GroupStatusChips } from './GroupStatusChips';
afterEach(() => { cleanup(); vi.clearAllMocks(); });
it('shows both real names without count pills or animated loaders', () => {
  render(<GroupStatusChips groupIds={['ext:123', '123', '456']} meta={{
    '123': { name: 'דירות בתל אביב', icon: null }, '456': { name: 'נדלן ברמת גן', icon: null },
  }} results={{ '123': { state: 'published' }, '456': { state: 'pending' } }} />);
  expect(screen.getAllByText('דירות בתל אביב')).toHaveLength(1);
  expect(screen.getByText('נדלן ברמת גן')).toBeInTheDocument();
  expect(screen.queryByText('2 קבוצות')).not.toBeInTheDocument();
  expect(screen.getByLabelText('פורסם')).toBeInTheDocument();
  expect(screen.getByLabelText('ממתין לאישור')).toBeInTheDocument();
  expect(document.querySelector('.animate-spin')).toBeNull();
  expect(screen.getByRole('button', { name: /דירות בתל אביב/ })).toHaveClass('border-0');
});
it('keeps group names visible while opening series details in an overlay', () => {
  render(<GroupStatusChips groupIds={['123', '456']} meta={{
    '123': { name: 'קבוצה א', icon: null }, '456': { name: 'קבוצה ב', icon: null },
  }}>series details</GroupStatusChips>);
  expect(screen.getByText('קבוצה א')).toBeVisible();
  expect(screen.queryByText('series details')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'פרטי קבוצות וקמפיינים' }));
  expect(screen.getByText('series details')).toBeVisible();
});
it('opens a single group directly without a dropdown, even when series children exist', () => {
  render(<GroupStatusChips groupIds={['ext:123']} meta={{ '123': { name: 'קבוצה יחידה', icon: null, url: 'https://www.facebook.com/groups/123' } }}>child</GroupStatusChips>);
  const pill = screen.getByRole('button', { name: /קבוצה יחידה/ });
  expect(pill).not.toHaveAttribute('aria-expanded');
  fireEvent.click(pill);
  expect(mocks.open).toHaveBeenCalledWith('https://www.facebook.com/groups/123');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByText('child')).not.toBeInTheDocument();
});
it('expands multiple campaign targets inline with only series details', () => {
  const { container } = render(<GroupStatusChips collapsedCounter groupIds={['123', 'ext:123', '456']} meta={{
    '123': { name: 'קבוצה א', icon: null }, '456': { name: 'קבוצה ב', icon: null },
  }}>series details</GroupStatusChips>);
  expect(screen.queryByText('קבוצה א')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '2 קבוצות' }));
  expect(screen.queryByText('קבוצה א')).not.toBeInTheDocument();
  expect(screen.queryByText('קבוצה ב')).not.toBeInTheDocument();
  expect(screen.getByText('series details')).toBeVisible();
  expect(container).toContainElement(screen.getByText('series details'));
  expect(document.querySelector('[data-radix-popper-content-wrapper]')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '2 קבוצות' }));
  expect(screen.queryByText('series details')).not.toBeInTheDocument();
});
it('leaves controlled series content to the parent card', () => {
  const onExpandedChange = vi.fn();
  render(<GroupStatusChips collapsedCounter expanded={false} onExpandedChange={onExpandedChange} detailsId="series-1" groupIds={['123', '456']}>details</GroupStatusChips>);
  const counter = screen.getByRole('button', { name: '2 קבוצות' });
  fireEvent.click(counter);
  expect(onExpandedChange).toHaveBeenCalledWith(true);
  expect(counter).toHaveAttribute('aria-controls', 'series-1');
  expect(screen.queryByText('details')).not.toBeInTheDocument();
});
it('shortens a long group name on one line while retaining its accessible full name', () => {
  const name = 'דירות במרכז להשכרה ולמכירה בתל אביב רמת גן גבעתיים והסביבה הקרובה';
  render(<GroupStatusChips groupIds={['123']} meta={{ '123': { name, icon: null } }} />);
  const target = screen.getByRole('button', { name });
  expect(target).toHaveClass('whitespace-nowrap', 'overflow-hidden');
  expect(target.lastElementChild).toHaveClass('truncate');
  expect(target.lastElementChild?.textContent?.length).toBeLessThanOrEqual(45);
  expect(target.lastElementChild).toHaveTextContent(/\.\.\.$/);
  expect(target.title).toContain(name);
});
it('derives icons from published, scheduled and failed results without treating missing ok as failure', () => {
  render(<GroupStatusChips defaultState="published" groupIds={['1', '2', '3', '4', '5']} results={{
    '1': { status: 'completed' }, '2': { status: 'scheduled' }, '3': { ok: false },
    '4': { post_url: 'https://www.facebook.com/groups/4/posts/5' }, '5': { code: 200 },
  }} />);
  expect(screen.getAllByLabelText('פורסם')).toHaveLength(3);
  expect(screen.getByLabelText('ממתין לאישור')).toBeInTheDocument();
  expect(screen.getByLabelText('נדחה')).toBeInTheDocument();
});
it('shows no status icon on the main card, only the single group name', () => {
  render(<GroupStatusChips collapsedCounter groupIds={['123']} meta={{ '123': { name: 'קבוצה יחידה', icon: null } }} />);
  const target = screen.getByRole('button', { name: /קבוצה יחידה/ });
  expect(target.querySelector('[aria-label="ממתין לאישור"]')).toBeNull();
  expect(target.querySelector('.truncate')).toHaveTextContent('קבוצה יחידה');
  expect(screen.queryByText('1 קבוצות')).not.toBeInTheDocument();
});
it('shows a downward arrow inside the multi-group counter pill without a status icon', () => {
  render(<GroupStatusChips collapsedCounter groupIds={['123', '456']} meta={{
    '123': { name: 'קבוצה א', icon: null }, '456': { name: 'קבוצה ב', icon: null },
  }} results={{ '123': { state: 'published' }, '456': { state: 'failed' } }}>details</GroupStatusChips>);
  const pill = screen.getByRole('button', { name: '2 קבוצות' });
  expect(pill.querySelector('svg')).not.toBeNull();
  expect(screen.queryByLabelText('פורסם')).toBeNull();
  expect(screen.queryByLabelText('נדחה')).toBeNull();
});
it('expands a truncated compact group name without opening Facebook', () => {
  const scrollWidth = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(500);
  const clientWidth = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
  const name = 'דירות במרכז להשכרה ולמכירה בתל אביב רמת גן גבעתיים והסביבה הקרובה';
  render(<GroupStatusChips collapsedCounter groupIds={['123']} meta={{ '123': { name, icon: null } }} />);
  expect(screen.getByRole('button', { name }).querySelector('.truncate')).toHaveTextContent(name);
  const target = screen.getByRole('button', { name: `הצגת שם הקבוצה המלא: ${name}` });
  fireEvent.click(target);
  expect(screen.getByRole('dialog')).toHaveTextContent(name);
  expect(mocks.open).not.toHaveBeenCalled();
  scrollWidth.mockRestore();
  clientWidth.mockRestore();
});
it('places the current status before the compact subpost name and updates it on refresh', () => {
  const props = { collapsedCounter: true, showStatus: true, groupIds: ['123'], meta: { '123': { name: 'קבוצה יחידה', icon: null } } };
  const { rerender } = render(<GroupStatusChips {...props} results={{ '123': { status: 'queued' } }} />);
  const target = screen.getByRole('button', { name: 'קבוצה יחידה' });
  expect(target.parentElement?.firstElementChild).toHaveAttribute('aria-label', 'ממתין לאישור');
  rerender(<GroupStatusChips {...props} results={{ '123': { status: 'completed' } }} />);
  expect(target.parentElement?.firstElementChild).toHaveAttribute('aria-label', 'פורסם');
  rerender(<GroupStatusChips {...props} results={{ '123': { state: 'failed', reason: 'posting restricted in this group' } }} />);
  expect(target.parentElement?.firstElementChild).toHaveAttribute('aria-label', 'מוגבל לפרסום');
  expect(screen.queryByLabelText('פורסם')).toBeNull();
});
it('uses a bold unframed green check and send-clock for target status', () => {
  render(<GroupStatusChips groupIds={['123', '456']} results={{ '123': { state: 'published' }, '456': { state: 'pending' } }} />);
  const published = screen.getByLabelText('פורסם');
  expect(published).toHaveClass('text-success');
  expect(published.querySelector('svg')).toHaveAttribute('stroke-width', '3.5');
  expect(published.querySelector('circle')).toBeNull();
  expect(screen.getByLabelText('ממתין לאישור').querySelector('path')).not.toBeNull();
});