import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { X as CloseIcon } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { notifyLicenseStatus } from '@/lib/licenseStatusNotify';
import { BrokerRegistryNameButton } from '@/components/admin/BrokerRegistryNameButton';
import type { LicenseState } from './UsersCommandCenter';

export type LicenseRequest = { id: string; user_id: string; license_number: string; registry_holder_name: string | null; certificate_path: string | null; status: string; created_at: string };

const STATE_TEXT: Record<LicenseState, string> = {
  verified: 'הרישיון אומת מול המאגר הלאומי',
  pending: 'בקשת אימות רישיון ממתינה לאישור שלך',
  failed: 'ניסינו לאמת את הרישיון ולא הצלחנו',
  none: 'הרישיון עוד לא נבדק',
};

/** Inline review under the card's top: the license, the registry name and certificate, and approve or reject for a waiting request. */
export function LicenseReviewPanel({ userId, name, state, license, request, onClose, children }: { userId: string; name: string; state: LicenseState | null; license: string | null; request: LicenseRequest | null; onClose: () => void; children?: ReactNode }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const refresh = () => Promise.all(['admin-license-requests', 'admin-registry-evidence', 'admin-broker-approvals', 'admin-broker-upgrade-requests', 'notif-admin-pending-licenses'].map(key => qc.invalidateQueries({ queryKey: [key] })));
  const review = async (approve: boolean) => {
    if (!request) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('review_broker_upgrade_request' as never, { _id: request.id, _approve: approve } as never);
      if (error) throw error;
      notifyLicenseStatus(userId);
      toast.success(approve ? 'הרישיון אושר והחשבון שודרג למתווך' : 'הבקשה נדחתה');
      await refresh();
      onClose();
    } catch (e) { toast.error(`הפעולה נכשלה${e instanceof Error && e.message ? `: ${e.message}` : ''}`); }
    finally { setBusy(false); }
  };
  const openCertificate = async () => {
    if (!request?.certificate_path) return;
    const { data } = await supabase.storage.from('broker-license-docs').createSignedUrl(request.certificate_path, 3600);
    if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener'); else toast.error('לא ניתן לפתוח את התעודה');
  };
  const number = request?.license_number ?? license;
  return <div dir="rtl" className="space-y-2 rounded-xl border bg-background p-2.5 text-right text-xs">
    <div className="flex items-center gap-2">
      <span className="min-w-0 flex-1 text-sm font-semibold">{state ? STATE_TEXT[state] : 'סוג משתמש וגישה לחשבון'}</span>
      <button type="button" className="shrink-0 p-1 text-muted-foreground hover:text-foreground" aria-label="סגירה" onClick={onClose}><CloseIcon className="h-3.5 w-3.5" /></button>
    </div>
    {/* The account's user type and access switch, in the same panel. */}
    {children && <div className="flex flex-wrap items-center gap-2 border-b border-border/60 pb-2">{children}</div>}
    {state && <p className="text-muted-foreground">{number ? <>רישיון <span dir="ltr" className="font-semibold text-foreground tabular-nums">{number}</span></> : 'עוד לא הוזן מספר רישיון'}{request?.registry_holder_name ? ` · במאגר: ${request.registry_holder_name}` : ''}</p>}
    {request?.certificate_path && <button type="button" className="font-semibold text-primary hover:underline" onClick={() => void openCertificate()}>צפייה בתעודה שהועלתה</button>}
    {state === 'pending' && request ? <div className="flex justify-center gap-2 pt-1">
      <Button size="sm" className="bg-success px-5 text-success-foreground hover:bg-success/90" disabled={busy} onClick={() => void review(true)}>אישור הרישיון של {name} (1)</Button>
      <Button size="sm" variant="outline" className="border-destructive/50 text-destructive hover:bg-destructive/10" disabled={busy} onClick={() => void review(false)}>דחייה</Button>
    </div> : state && state !== 'verified' && number && /^[1-9][0-9]{0,9}$/.test(number) && <div className="flex items-center gap-2">
      <span className="text-muted-foreground">בדיקה מול המאגר הלאומי:</span>
      <BrokerRegistryNameButton userId={userId} license={number} onUpdated={() => void refresh()} />
    </div>}
  </div>;
}
