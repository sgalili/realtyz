import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { PlayCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';
import { armInviteSimulation } from '@/lib/brokerOutreach.functions';

/** Super Admin rehearsal of a first-time invited broker entry on the admin's own account and properties. */
export function InviteSimulationCard() {
  const arm = useServerFn(armInviteSimulation);
  const [busy, setBusy] = useState(false);
  const start = async (signOut: boolean) => {
    setBusy(true);
    try {
      const result = await arm();
      if (signOut) await supabase.auth.signOut();
      window.location.assign(result.path);
    } catch {
      toast.error('לא ניתן להפעיל את הסימולציה כרגע');
      setBusy(false);
    }
  };
  return <Card>
    <CardHeader>
      <CardTitle className="text-lg">סימולציית כניסה ראשונה של מתווך מוזמן</CardTitle>
      <CardDescription>עוברים על החוויה המלאה של מתווך שמקבל הזמנה בפעם הראשונה, על החשבון שלך והנכסים הקיימים בו, בלי ליצור מתווך חדש. לאחר הכניסה ריטה שולחת לוואטסאפ שלך את ההודעה הקולית. הסימולציה בתוקף ל-30 דקות.</CardDescription>
    </CardHeader>
    <CardContent className="flex flex-wrap gap-2">
      <Button type="button" disabled={busy} onClick={() => void start(true)} className="gap-2"><PlayCircle className="h-4 w-4" />התחלה כמשתמש לא מחובר (קוד אימות)</Button>
      <Button type="button" variant="outline" disabled={busy} onClick={() => void start(false)}>התחלה עם החיבור הקיים</Button>
    </CardContent>
  </Card>;
}
