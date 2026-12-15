import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Clapperboard, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { setRecordingMode, useRecordingMode } from '@/lib/recordingMode';
import { seedRecordingWorkspace } from '@/lib/demoRecordingSeed.functions';
import { RECORDING_ACCOUNT } from '@/lib/demoRecordingSeed';
import { supabase } from '@/integrations/supabase/client';

/** Fills a separate recording account with the fictional demo properties and clients, for tutorial videos. */
export function SuperAdminRecordingSeedCard() {
  const [phone, setPhone] = useState('');
  const seed = useMutation({
    mutationFn: async () => {
      // Creates the account silently (no message is sent); an existing account with this number is reused.
      const { data: created } = await supabase.functions.invoke('super-admin-create-user', { body: { full_name: RECORDING_ACCOUNT.name, phone_e164: phone, user_type: 'broker', broker_license_number: RECORDING_ACCOUNT.license, approve_broker: true } });
      try { return await seedRecordingWorkspace({ data: { phone, origin: window.location.origin } }); }
      catch (e) {
        // An existing account (email or phone already registered) is expected; the seed's own error is the one that matters.
        const seedError = (e as Error).message;
        const exists = created?.code === 'email_exists' || created?.code === 'phone_exists';
        throw new Error(!exists && typeof created?.error === 'string' && /לא נמצא חשבון/.test(seedError) ? created.error : seedError);
      }
    },
    onSuccess: r => { toast.success(`חשבון הצילום עודכן. נכסים: ${r.listings}, סיורים: ${r.tours}, משימות: ${r.tasks}, קמפיינים: ${r.campaigns}`); for (const note of r.notes) toast.info(note); },
    onError: (e: Error) => toast.error(e.message),
  });
  const ready = /^(?:05\d{8}|\+?9725\d{8})$/.test(phone.replace(/[-\s]/g, ''));
  const recording = useRecordingMode();
  return <Card dir="rtl" className="border-primary/20">
    <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Clapperboard className="h-4 w-4 text-primary" />חשבון צילום להדרכות</CardTitle></CardHeader>
    <CardContent className="grid gap-3">
      <p className="text-sm text-muted-foreground">יוצר חשבון אמיתי נפרד בשם יואב כהן וממלא אותו בנכסים ובלקוחות המומצאים של ההדגמה. ההתחברות אליו בקוד SMS לנייד הזה. ריטה במצב חצי אוטומטי בלבד, והלקוח היחיד עם מספר אמיתי הוא יורם וקנין (0537929952).</p>
      <div className="grid gap-1.5"><Label htmlFor="rec-phone">הנייד של חשבון הצילום</Label><Input id="rec-phone" inputMode="tel" dir="ltr" value={phone} onChange={e => setPhone(e.target.value)} /></div>
      <div className="flex items-center justify-between gap-3 rounded-md bg-muted/40 p-3"><Label htmlFor="recording-mode" className="text-base">מצב צילום: מסתיר את פס ההדגמה ואת כפתורי ההרשמה וההתחברות בדפדפן הזה</Label><Switch id="recording-mode" checked={recording} onCheckedChange={setRecordingMode} /></div>
      <div className="flex justify-end"><Button disabled={!ready || seed.isPending} onClick={() => seed.mutate()}>{seed.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'יצירת חשבון הצילום'}</Button></div>
    </CardContent>
  </Card>;
}
export default SuperAdminRecordingSeedCard;
