import { useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Check } from 'lucide-react';
import { BrandLogo } from '@/components/social/BrandLogo';
import { OFFICIAL_WABA_PHONE } from '@/lib/officialWa';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

type Mode = 'official_meta' | 'qr_session';

const OPTIONS: Array<{ value: Mode; title: string; hint: string }> = [
  {
    value: 'official_meta',
    title: 'מספר TORAFF הרשמי (Meta)',
    hint: '',
  },
  {
    value: 'qr_session',
    title: 'מספר ווטסאפ אישי ',
    hint: '',
  },
];

// Regular users only choose: Rita's official number (shown) or their personal number. No credentials or settings.
const MEMBER_OPTIONS: Array<{ value: Mode; title: string; hint: string }> = [
  { value: 'official_meta', title: 'ריטה · וואטסאפ רשמי', hint: formatPhoneDisplay(OFFICIAL_WABA_PHONE) },
  { value: 'qr_session', title: 'מספר ווטסאפ אישי', hint: '' },
];

/**
 * Workspace-wide WhatsApp method selection. The chosen method applies to every
 * message the workspace sends and receives across the app.
 * Exception: verification codes (OTP) always ship from the official TORAFF
 * Meta number, whatever is selected here.
 */
export function WhatsAppConnectionModeCard({ memberView = false }: { memberView?: boolean } = {}) {
  const ownerId = useActiveWorkspaceOwnerId();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<Mode | null>(null);
  const [mode, setMode] = useState<Mode>('official_meta');
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    if (!ownerId) return;
    let cancelled = false;
    void (async () => {
      const { data } = await supabase
        .from('workspace_whatsapp_settings' as never)
        .select('connection_type')
        .eq('workspace_owner_id', ownerId)
        .maybeSingle();
      if (cancelled) return;
      const value = String((data as any)?.connection_type ?? 'official_meta');
      setMode(value === 'qr_session' ? 'qr_session' : 'official_meta');
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [ownerId]);

  const apply = async (value: Mode) => {
    if (!ownerId || value === mode) return;
    setSaving(value);
    const { error } = await supabase
      .from('workspace_whatsapp_settings' as never)
      .upsert(
        { workspace_owner_id: ownerId, connection_type: value } as never,
        { onConflict: 'workspace_owner_id' } as never,
      );
    setSaving(null);
    if (error) {
      toast.error('שמירת אופן החיבור נכשלה', { description: error.message });
      return;
    }
    setMode(value);
    // Let the personal-number card show/hide its QR action immediately.
    window.dispatchEvent(new CustomEvent('realtyz:wa-mode-changed', { detail: value }));
    toast.success(
      value === 'qr_session'
        ? 'כל ההודעות במרחב העבודה יישלחו מהמספר האישי'
        : memberView ? 'כל ההודעות במרחב העבודה יישלחו מוואטסאפ הרשמי של ריטה' : 'כל ההודעות במרחב העבודה יישלחו מהמספר הרשמי של Meta',
    );
  };

  // Switching from the official Meta number to a personal number changes the
  // sending identity for the whole workspace — always confirm first.
  const choose = (value: Mode) => {
    if (value === mode) return;
    if (mode === 'official_meta' && value === 'qr_session') {
      setConfirm(true);
      return;
    }
    void apply(value);
  };

  return (
    <Card data-keep dir="rtl" className="border-0 bg-transparent shadow-none">
      <CardContent className="space-y-2 p-0">
        {loading ? (
          <Skeleton className="h-20 w-full" />
        ) : (
          <div className="space-y-2">
            {(memberView ? MEMBER_OPTIONS : OPTIONS).map((opt) => {
              const active = mode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => choose(opt.value)}
                  disabled={!!saving}
                  className={cn(
                    'flex w-full items-start justify-between gap-3 rounded-lg border p-3 text-right transition-colors',
                    active ? 'border-primary bg-primary/5' : 'hover:bg-muted/40',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <BrandLogo platform={opt.value === 'official_meta' ? 'meta' : 'whatsapp'} size={20} className="shrink-0" />
                    <span className="min-w-0">
                      <span className={cn('block text-sm', active ? 'font-bold' : 'font-medium')}>{opt.title}</span>
                      {opt.hint && <span dir="ltr" className="block text-right text-xs text-muted-foreground">{opt.hint}</span>}
                    </span>
                  </span>
                  {active && <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
                </button>
              );
            })}
          </div>
        )}
      </CardContent>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent dir="rtl" className="text-right">
          <AlertDialogHeader>
            <AlertDialogTitle>להחליף למספר ווטסאפ אישי?</AlertDialogTitle>
            <AlertDialogDescription>
              {memberView ? 'כל ההודעות במרחב העבודה יישלחו ויתקבלו מהמספר האישי במקום מוואטסאפ הרשמי של ריטה.' : 'כל ההודעות במרחב העבודה יישלחו ויתקבלו מהמספר האישי במקום מהמספר הרשמי של Meta.'}
              קודי אימות ימשיכו להישלח מהמספר הרשמי. יש לסרוק קוד QR כדי להשלים את החיבור.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ביטול</AlertDialogCancel>
            <AlertDialogAction onClick={() => void apply('qr_session')}>החלפה</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

export default WhatsAppConnectionModeCard;
