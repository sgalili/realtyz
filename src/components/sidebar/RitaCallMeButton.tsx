import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQuery } from '@tanstack/react-query';
import { Phone } from 'lucide-react';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { startRitaCall } from '@/lib/ritaVoice.functions';
import { agorotToCredits } from '@/lib/credits';
import { formatPhoneDisplay } from '@/lib/ritaCallMe';

/** Red phone icon beside the Rita composer: after explicit confirmation Rita calls the user's own saved phone. */
export function RitaCallMeButton({ className = 'text-call' }: { className?: string } = {}) {
  const { user } = useAuth();
  const call = useServerFn(startRitaCall);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data } = useQuery({
    queryKey: ['rita-call-me', user?.id],
    enabled: !!user?.id && open,
    queryFn: async () => {
      const [{ data: profile }, { data: price }] = await Promise.all([
        supabase.from('profiles').select('phone').eq('id', user!.id).maybeSingle(),
        supabase.from('action_pricing').select('price_agorot').eq('action_key', 'ai_call_minute').maybeSingle(),
      ]);
      return { phone: profile?.phone ?? '', credits: price ? agorotToCredits(Number(price.price_agorot)) : null };
    },
  });
  if (!user) return null;
  const phone = data?.phone ? formatPhoneDisplay(data.phone) : '';
  const dial = async () => {
    setBusy(true);
    try {
      // The server derives the role from the account's verified roles; the saved profile phone is the only target it accepts.
      await call({ data: { phone_number: data?.phone ?? '', source: 'broker_assistant', record_call: false } });
      toast.success('ריטה מתקשרת אליך עכשיו');
      setOpen(false);
    } catch (error) {
      toast.error(ritaCallErrorMessage(error));
    } finally { setBusy(false); }
  };
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label="ריטה תתקשר אליי" title="ריטה תתקשר אליי" className={`shrink-0 border-0 bg-transparent p-0 ${className}`}>
      <Phone className="h-5 w-5" />
    </button>
    <AlertDialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
      <AlertDialogContent dir="rtl">
        <AlertDialogHeader>
          <AlertDialogTitle>לקבל שיחה של ריטה?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-right">
              <p>האם תרצה שריטה תתקשר אליך למספר הטלפון שלך?</p>
              <p className="font-semibold text-foreground" dir="ltr">{phone || 'אין מספר טלפון שמור בפרופיל'}</p>
              <p>מחיר: {data?.credits != null ? `${data.credits.toLocaleString('he-IL', { maximumFractionDigits: 2 })} קרדיטים לדקה` : 'טוען…'}</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-row justify-between">
          <AlertDialogCancel disabled={busy}>ביטול</AlertDialogCancel>
          <AlertDialogAction disabled={busy || !phone || data?.credits == null} onClick={(event) => { event.preventDefault(); void dial(); }}>{busy ? 'מחייגת…' : 'אישור וחיוג'}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}

export function ritaCallErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (message.includes('מאומת')) return 'השיחה לא הופעלה: מספר הטלפון בפרופיל חסר או אינו תקין. עדכנו אותו בפרופיל ונסו שוב.';
  if (message.includes('ElevenLabs אינו מחובר')) return 'השיחה לא הופעלה: שירות השיחות של ריטה אינו מחובר כרגע.';
  if (/קרדיט|balance|יתרה/.test(message)) return 'השיחה לא הופעלה: אין כרגע מספיק יתרה אצל שירות השיחות.';
  if (message.includes('דחה')) return 'השיחה לא הופעלה: שירות השיחות דחה את הבקשה. נסו שוב בעוד כמה דקות.';
  if (message.includes('נשלחה אך')) return 'ייתכן שהשיחה כבר יצאה, אבל שמירת הפרטים נכשלה. אל תחייגו שוב לפני שתבדקו את הטלפון.';
  if (message.includes('התחברות') || message === 'Unauthorized') return 'השיחה לא הופעלה: יש להתחבר מחדש.';
  return 'השיחה לא הופעלה בגלל תקלה זמנית. נסו שוב בעוד כמה דקות.';
}
