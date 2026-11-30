import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { MessageCircle, PlayCircle, Send, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { armInviteSimulation } from '@/lib/brokerOutreach.functions';
import { completeInviteSimulation } from '@/lib/brokerOutreach.functions';
import { cleanIntlPhone, waMeLink, officialWaLink } from '@/lib/officialWa';

export function InviteSimulationCard() {
  const arm = useServerFn(armInviteSimulation);
  const complete = useServerFn(completeInviteSimulation);
  const [busy, setBusy] = useState(false);
  const [friendOpen, setFriendOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const start = async () => {
    // Reserve the tab during the click so mobile browsers do not block it after the request.
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    setBusy(true);
    try {
      const result = await arm();
      if (tab) tab.location.href = result.whatsappUrl;
      else window.location.assign(result.whatsappUrl);
    } catch {
      tab?.close();
      toast.error('לא ניתן להפעיל את הסימולציה כרגע');
    } finally { setBusy(false); }
  };
  const replay = async () => {
    setBusy(true);
    try {
      await arm();
      const result = await complete();
      if (result.simulated && result.voice === 'accepted') toast.success('ההקלטה התקבלה לשליחה בוואטסאפ');
      else toast.error(result.simulated ? result.error ?? 'ההקלטה לא נשלחה' : 'לא נמצאה סימולציה פעילה');
    } catch { toast.error('שליחת ההקלטה לא הושלמה'); }
    finally { setBusy(false); }
  };
  const sendFriend = () => {
    const digits = cleanIntlPhone(phone);
    if (!/^[1-9]\d{7,14}$/.test(digits)) { toast.error('יש להזין מספר טלפון תקין'); return; }
    const link = officialWaLink('היי ריטה, אשמח לקבל הסבר מלא על TORAFF');
    window.open(waMeLink(digits, `היי, רוצה להכיר את TORAFF וריטה? אפשר לשלוח לריטה את ההודעה המוכנה כאן:\n${link}`), '_blank', 'noopener,noreferrer');
    setFriendOpen(false);
  };
  return <Card dir="rtl">
    <CardHeader><CardTitle className="text-lg">הדגמת TORAFF עם ריטה</CardTitle></CardHeader>
    <CardContent className="flex flex-wrap gap-2">
      <Button disabled={busy} onClick={() => void start()} className="gap-2"><MessageCircle className="h-4 w-4" />שיחה עם ריטה בוואטסאפ</Button>
      <Button variant="outline" onClick={() => setFriendOpen(true)} className="gap-2"><Users className="h-4 w-4" />הדגמה לחבר</Button>
      <Button variant="outline" disabled={busy} onClick={() => void replay()} className="gap-2"><PlayCircle className="h-4 w-4" />בדיקת ההקלטה בחיבור הקיים</Button>
    </CardContent>
    <Dialog open={friendOpen} onOpenChange={setFriendOpen}>
      <DialogContent dir="rtl" className="w-[calc(100%-2rem)]">
        <DialogHeader><DialogTitle>הדגמה לחבר</DialogTitle></DialogHeader>
        <Label htmlFor="friend-demo-phone">מספר וואטסאפ</Label>
        <Input id="friend-demo-phone" type="tel" dir="ltr" value={phone} onChange={event => setPhone(event.target.value)} autoComplete="tel" />
        <Button onClick={sendFriend} className="gap-2"><Send className="h-4 w-4" />פתיחה בוואטסאפ</Button>
      </DialogContent>
    </Dialog>
  </Card>;
}
