import { useState } from 'react';
import { useAdminAccountDirectory } from '@/hooks/useAdminAccountDirectory';
import { emptyAdminUserFilters, matchesAdminUser } from '@/lib/adminUserFilters';
import { AccountReinvitationActions } from './AccountReinvitationActions';
import { AgencyIdentity } from '@/components/community/AgencyIdentity';
import { Button } from '@/components/ui/button';
import { useWorkspace } from '@/hooks/useWorkspace';
import { useNavigate } from '@/lib/router-compat';
import { ChevronLeft, ChevronRight, UserRound } from 'lucide-react';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { toast } from 'sonner';

export function ExistingAccountsDirectory({ search }: { search: string }) {
  const { profiles, agencies, roles } = useAdminAccountDirectory();
  const { setActiveWorkspace } = useWorkspace();
  const navigate = useNavigate();
  const [offset, setOffset] = useState(0);
  const [previousSearch, setPreviousSearch] = useState(search);
  if (previousSearch !== search) { setPreviousSearch(search); setOffset(0); }
  if (profiles.isPending) return <p role="status">טוען חשבונות קיימים…</p>;
  if (profiles.isError || roles.isError) return <p role="alert" className="text-destructive">לא ניתן לטעון חשבונות קיימים.</p>;
  const rows = (profiles.data ?? []).filter(p => matchesAdminUser({ ...p, office_name: agencies.data?.[p.id]?.agency_name ?? null }, [], search, emptyAdminUserFilters));
  return <section dir="rtl" className="space-y-2">
    {agencies.isError && <p role="alert" className="text-destructive">שמות המשרדים לא נטענו. אפשר לחפש לפי שם משתמש.</p>}
    {!rows.length && <p>לא נמצאו חשבונות</p>}
    {rows.slice(offset, offset + 30).map(p => <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-3">
      <div className="min-w-0 flex-1"><Button variant="link" className="h-auto max-w-full justify-start whitespace-normal p-0 text-right text-base font-semibold" onClick={async () => { try { await setActiveWorkspace(p.id); navigate('/profile'); } catch { toast.error('לא ניתן לפתוח את סביבת העבודה. נסו שוב.'); } }}><UserRound className="h-4 w-4 shrink-0" />{p.full_name || p.email || 'חשבון קיים'}</Button>
        {agencies.data?.[p.id] && <AgencyIdentity name={agencies.data[p.id]?.agency_name} logoUrl={agencies.data[p.id]?.agency_logo_url} />}
        <p className="break-all text-sm text-muted-foreground" dir="ltr">{p.email || (p.phone ? formatPhoneDisplay(p.phone) : '')}</p>
      </div>
      <AccountReinvitationActions key={p.id} account={p} compact />
    </div>)}
    <div className="flex items-center justify-between py-2"><Button variant="ghost" size="icon" aria-label="העמוד הקודם" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 30))}><ChevronRight className="h-4 w-4" /></Button><span className="text-sm">{rows.length ? `${offset + 1}–${Math.min(offset + 30, rows.length)} / ${rows.length}` : '0'}</span><Button variant="ghost" size="icon" aria-label="העמוד הבא" disabled={offset + 30 >= rows.length} onClick={() => setOffset(offset + 30)}><ChevronLeft className="h-4 w-4" /></Button></div>
  </section>;
}