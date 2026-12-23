import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SidebarWalletIndicator } from './SidebarWalletIndicator';
import { APP_TOUR_EVENT } from '@/lib/appWalkthrough';

const mocks = vi.hoisted(() => ({ navigate: vi.fn(), mobile: vi.fn(), desktop: vi.fn(), count: 0, admin: false, brokersOnly: false }));
vi.mock('@/lib/router-compat', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: mocks.count }), useQueryClient: () => ({ invalidateQueries: () => undefined }), useMutation: () => ({ mutate: () => undefined, isPending: false }) }));
vi.mock('@/hooks/useSubscription', () => ({ useCreditWallet: () => ({ data: { balance: 200 }, isLoading: false }) }));
vi.mock('@/hooks/useWorkspace', () => ({ useActiveWorkspaceOwnerId: () => 'workspace' }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'test' } }) }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ isTeamMember: true, isSuperAdmin: mocks.admin, loading: false }) }));
vi.mock('@/components/admin/SuperAdminLeadAlert', () => ({ SuperAdminLeadAlert: ({ onNavigate }: { onNavigate: () => void }) => <button type="button" aria-label="סופר אדמין" onClick={onNavigate} /> }));
vi.mock('@/hooks/useAppMode', () => ({ useAppMode: () => ({ isPartnerMode: false }) }));
vi.mock('@/hooks/usePlatformMode', () => ({ useBrokersOnly: () => mocks.brokersOnly }));
vi.mock('@/components/ui/sidebar', () => ({ useSidebar: () => ({ setOpen: mocks.desktop, setOpenMobile: mocks.mobile }) }));

describe('sidebar wallet and incoming-lead counter', () => {
  beforeEach(() => { mocks.count = 0; mocks.admin = false; mocks.brokersOnly = false; vi.clearAllMocks(); });
  it('shows credits, keeps the counter visible at zero and closes drawer on wallet navigation', () => {
    render(<SidebarWalletIndicator />);
    expect(screen.getByText('800')).toBeInTheDocument();
    expect(screen.getByText('לקוחות')).toBeInTheDocument();
    expect(screen.getByLabelText('מספר לקוחות שהתקבלו')).toHaveTextContent('0');
    expect(screen.queryByText('חדשים')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'הסבר על לקוחות חדשים' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'ארנק ותשלומים' }));
    expect(mocks.mobile).toHaveBeenCalledWith(false);
    expect(mocks.desktop).toHaveBeenCalledWith(false);
    expect(mocks.navigate).toHaveBeenCalledWith('/wallet');
  });
  it('puts the live counter before the label and closes on navigation', () => {
    mocks.count = 3;
    render(<SidebarWalletIndicator />);
    const button = screen.getByRole('button', { name: 'לקוחות שהתקבלו: 3' });
    const badge = screen.getByLabelText('מספר לקוחות שהתקבלו');
    expect(button).toContainElement(badge);
    expect(badge.compareDocumentPosition(screen.getByText('לקוחות')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('button', { name: /מה מייצג/ })).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(mocks.navigate).toHaveBeenCalledWith('/clients/buyers');
    expect(mocks.mobile).toHaveBeenCalledWith(false);
  });
  it('never shows the Super Admin shortcut in the drawer; it lives in the site header', () => {
    mocks.admin = true;
    render(<SidebarWalletIndicator />);
    expect(screen.queryByRole('button', { name: 'סופר אדמין' })).toBeNull();
  });
  it('keeps broker help available while settings stays inside the account card', () => {
    mocks.brokersOnly = true;
    const dispatch = vi.spyOn(window, 'dispatchEvent');
    render(<SidebarWalletIndicator />);
    expect(screen.queryByLabelText('מספר לקוחות שהתקבלו')).toBeNull();
    expect(screen.queryByText('לקוחות')).toBeNull();
    expect(screen.queryByRole('button', { name: 'הגדרות' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'הדרכה' }));
    expect(dispatch.mock.calls.some(([event]) => event.type === APP_TOUR_EVENT)).toBe(true);
    expect(mocks.mobile).toHaveBeenCalledWith(false);
    expect(mocks.desktop).toHaveBeenCalledWith(false);
  });
  it('never shows the broker lead badge, even with a positive count', () => {
    mocks.brokersOnly = true;
    mocks.count = 4;
    render(<SidebarWalletIndicator />);
    expect(screen.queryByText('לקוחות')).toBeNull();
    expect(screen.queryByLabelText('מספר לקוחות שהתקבלו')).toBeNull();
    expect(screen.queryByRole('button', { name: 'לקוחות שהתקבלו: 4' })).toBeNull();
    expect(screen.getByRole('button', { name: 'ארנק ותשלומים' })).toBeInTheDocument();
  });
});
