import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { startGoogleOAuth } from '@/components/profile/GoogleServiceConnectCard';

const DOMAIN = 'toraff.co.il';
const clean = (raw: string) => raw.toLowerCase().normalize('NFKD').replace(/[^a-z0-9._-]/g, '').replace(/^[._-]+|[._-]+$/g, '').slice(0, 32);

const GoogleG = () => (
  <svg aria-hidden="true" width="18" height="18" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
);

/**
 * "Add email" on the profile: the same choice as the email campaign sender setup.
 * Google's official sign in for the client's own Gmail, or a name on the TORAFF domain;
 * the confirm button appears only once a name is typed.
 */
export function EmailSenderDialog({ open, onOpenChange, onAdded }: { open: boolean; onOpenChange: (open: boolean) => void; onAdded?: (address: string) => void }) {
  const [prefix, setPrefix] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) setPrefix(''); }, [open]);

  const save = async () => {
    const alias = clean(prefix);
    if (alias.length < 2 || saving) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc('set_workspace_email_alias' as never, { p_alias: alias } as never);
      if (error) {
        const m = error.message || '';
        toast.error(m.includes('alias_taken') || (error as any).code === '23505' ? 'הכתובת תפוסה, בחרו שם אחר'
          : m.includes('alias_reserved') ? 'כתובת זו שמורה למערכת, בחרו שם אחר'
          : m.includes('only_workspace_owner') ? 'רק בעל מרחב העבודה יכול להגדיר את התיבה'
          : 'שמירת הכתובת נכשלה');
        return;
      }
      toast.success(`התיבה הוגדרה: ${alias}@${DOMAIN}`);
      onAdded?.(`${alias}@${DOMAIN}`);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-w-md">
        <DialogHeader><DialogTitle className="text-right">הוספת אימייל</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <button type="button" onClick={() => void startGoogleOAuth('gmail')} className="inline-flex h-12 w-full items-center justify-center gap-[10px] rounded-full bg-[#F2F2F2] px-4 text-[15px] font-medium leading-5 text-[#1F1F1F] transition hover:bg-[#E8E8E8]" style={{ fontFamily: "'Google Sans', Roboto, Arial, sans-serif" }}>
            <GoogleG />התחברות עם Gmail
          </button>
          <div className="flex items-center gap-3 text-sm text-muted-foreground" aria-hidden><span className="h-px flex-1 bg-border" />או<span className="h-px flex-1 bg-border" /></div>
          <div dir="ltr" className="flex items-stretch overflow-hidden rounded-lg border border-border bg-background focus-within:ring-2 focus-within:ring-primary/50">
            <Input value={prefix} onChange={(e) => setPrefix(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void save(); }} placeholder="yourname" aria-label="שם התיבה בדומיין TORAFF" dir="ltr" className="h-11 flex-1 rounded-none border-0 text-left font-mono text-base placeholder:text-[#b8bec7] focus-visible:ring-0 focus-visible:ring-offset-0" />
            <div className="flex items-center border-l border-border bg-muted/60 px-3 font-mono text-sm">@{DOMAIN}</div>
          </div>
          {prefix.trim() && <Button type="button" variant="success" className="w-full" disabled={clean(prefix).length < 2 || saving} onClick={() => void save()}>
            {saving ? 'שומר…' : 'אישור'}
          </Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
