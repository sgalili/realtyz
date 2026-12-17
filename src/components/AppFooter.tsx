import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { Link, useLocation } from '@/lib/router-compat';
import { useUserRole } from '@/hooks/useUserRole';
import { Accessibility } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AccessibilityMenu } from '@/components/accessibility/AccessibilityMenu';

/** Canonical legal footer shared by public, account and administration pages. */
export function AppFooter() {
  const brokersOnly = useBrokersOnly();
  const { isSuperAdmin } = useUserRole();
  const { pathname } = useLocation();
  // The Super Admin sees the legal footer only on the site's home page, never inside the management pages.
  if (isSuperAdmin && pathname !== '/') return null;
  return (
    <footer className="auth-page-footer" dir="rtl" aria-label="תחתית האתר">
      <div className="auth-footer-legal">
        <span className="auth-footer-copyright"><span dir="ltr">© 2026 <a href="https://toraff.co.il" className="hover:underline">TORAFF</a></span></span>
        <div className="auth-footer-links">
          <AccessibilityMenu trigger={<Button type="button" variant="ghost" className="auth-footer-accessibility" aria-label="פתיחת תפריט נגישות"><Accessibility aria-hidden="true" /><span>נגישות</span></Button>} />
          <span className="auth-footer-separator" aria-hidden="true" />
          <Link to="/terms">תנאים</Link>
          <Link to="/privacy-policy">פרטיות</Link>
          <Link to="/commission-mechanism">{brokersOnly ? 'מחירים' : 'עמלות'}</Link>
        </div>
      </div>
    </footer>
  );
}
