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
  { value: 'official_meta', title: 'ריטה · הוואטסאפ של ריטה', hint: formatPhoneDisplay(OFFICIAL_WABA_PHONE) },
  { value: 'qr_session', title: 'מספר הוואטסאפ שלי', hint: '' },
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
  const [confirm, setConfirm] = useState<Mode | null>(null);

  useEffect(() => {
    if (!ownerId) return;
    let cancelled = false;
    void (async () => {
      const { data } = await supabase
        .from('workspace_whatsapp_settings' as never)
        .select('*')
        .eq('workspace_owner_id', ownerId)
        .maybeSingle();
      if (cancelled) return;
      const value = String((data as any)?.default_sender ?? (data as any)?.connection_type ?? 'official_meta');
      setMode(value === 'qr_session' ? 'qr_session' : 'official_meta');
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [ownerId]);

  const apply = async (value: Mode) => {
    if (!ownerId || value === mode) return;
    setSaving(value);
    // Only the default sender changes; the personal connection stays linked so personal features keep working.
    // Choosing the personal number also marks the connection type it needs.
    const row = value === 'qr_session' ? { workspace_owner_id: ownerId, default_sender: value, connection_type: value } : { workspace_owner_id: ownerId, default_sender: value };
    let { error } = await supabase.from('workspace_whatsapp_settings' as never).upsert(row as never, { onConflict: 'workspace_owner_id' } as never);
    // Before the database update: keep the old behavior.
    if (error && /default_sender/.test(error.message)) ({ error } = await supabase.from('workspace_whatsapp_settings' as never).upsert({ workspace_owner_id: ownerId, connection_type: value } as never, { onConflict: 'workspace_owner_id' } as never));
    setSaving(null);
    if (error) {
      toast.error('שמירת אופן החיבור נכשלה', { description: error.message });
      return;
    }
    setMode(value);
    // Let the personal-number card show/hide its QR action immediately.
    window.dispatchEvent(new CustomEvent('realtyz:wa-mode-changed', { detail: value }));
    toast.success(value === 'qr_session' ? 'הודעות רגילות מהמערכת יישלחו מהמספר האישי' : 'הודעות רגילות מהמערכת יישלחו מהמספר הרשמי');
  };

  // Switching from the official Meta number to a personal number changes the
  // sending identity for the whole workspace — always confirm first.
  // Every switch first explains what each number does.
  const choose = (value: Mode) => {
    if (value === mode) return;
    setConfirm(value);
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
                    <BrandLogo platform={opt.value === 'official_meta' ? 'whatsapp_official' : 'whatsapp'} size={20} className="shrink-0" />
                    <span className="min-w-0">
                      <span className={cn('block text-sm', active ? 'font-bold' : 'font-medium')}>{opt.title}</span>
                      {opt.hint && <span dir="ltr" className="block text-right text-xs text-muted-foreground">{opt.hint}</span>}
                    </span>
                  </span>
                  {active ? <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary"><Check className="h-4 w-4" />ברירת מחדל</span> : <span className="shrink-0 text-xs text-muted-foreground">{opt.value === 'official_meta' ? 'תמיד מחובר' : 'תוספת לבחירה'}</span>}
                </button>
              );
            })}
          </div>
        )}
      </CardContent>

      <AlertDialog open={confirm !== null} onOpenChange={open => { if (!open) setConfirm(null); }}>
        <AlertDialogContent dir="rtl" className="max-h-[85dvh] overflow-y-auto text-right">
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === 'qr_session' ? 'שליחה רגילה מהמספר האישי?' : 'שליחה רגילה מהמספר הרשמי?'}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-base leading-relaxed text-foreground">
                <p>שני המספרים עובדים במקביל. הבחירה כאן קובעת רק מאיזה מספר יוצאות הודעות רגילות מהמערכת, כמו הודעה מכרטיס לקוח. בכל קמפיין בוחרים בנפרד מאיזה מספר לשלוח.</p>
                <div className="rounded-lg border p-3">
                  <p className="flex items-center gap-2 font-semibold"><BrandLogo platform="whatsapp_official" size={18} />הוואטסאפ של ריטה (Meta): תמיד מחובר וחובה</p>
                  <p className="mt-1 text-sm text-muted-foreground">קודי אימות, התראות מהמערכת, תבניות וקמפיינים רשמיים, ושיחות של ריטה מהמספר הרשמי. ממשיך לעבוד גם כשבוחרים במספר האישי.</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="flex items-center gap-2 font-semibold"><BrandLogo platform="whatsapp" size={18} />הוואטסאפ שלי: תוספת לבחירתך, לא חובה</p>
                  <p className="mt-1 text-sm text-muted-foreground">בתשלום אחרי תקופת הניסיון. מאפשר קמפיינים לאנשי קשר ולקבוצות מהמספר שלך, סטורי, ניטור והתערבות בקבוצות, סריקת שיחות בכרטיס הלקוח ומענה של ריטה בשמך. כשבוחרים במספר הרשמי כברירת מחדל, כל אלה ממשיכים לעבוד מהמספר האישי.</p>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ביטול</AlertDialogCancel>
            <AlertDialogAction onClick={() => { const next = confirm; setConfirm(null); if (next) void apply(next); }}>אישור</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

export default WhatsAppConnectionModeCard;
