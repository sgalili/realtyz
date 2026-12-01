import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { ChevronDown, Copy, ExternalLink, MessageCircle, PlayCircle, Send, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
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
  const [isExpanded, setIsExpanded] = useState(false);
  const [friendOpen, setFriendOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [waLink, setWaLink] = useState<string | null>(null);
  const start = async () => {
    setBusy(true);
    try {
      const result = await arm();
      const destination = new URL(result.whatsappUrl);
      if (destination.protocol !== 'https:' || destination.hostname !== 'wa.me' || !destination.searchParams.get('text')) throw new Error('invalid_whatsapp_link');
      // Never navigate the embedded frame: WhatsApp refuses framing. Open a new tab, and keep a direct link/copy fallback.
      setWaLink(destination.href);
      window.open(destination.href, '_blank', 'noopener,noreferrer');
    } catch {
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
    <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
    <CardHeader className="p-0">
      <CardTitle className="text-lg">
        <CollapsibleTrigger asChild>
          <Button variant="ghost" className="h-auto w-full justify-between gap-3 whitespace-normal p-6 text-start text-lg font-semibold">
            <span>הדגמת TORAFF עם ריטה</span>
            <ChevronDown className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${isExpanded ? 'rotate-180' : ''}`} />
          </Button>
        </CollapsibleTrigger>
      </CardTitle>
    </CardHeader>
    <CollapsibleContent>
    <CardContent className="flex flex-wrap gap-2">
      <Button disabled={busy} onClick={() => void start()} className="gap-2"><MessageCircle className="h-4 w-4" />שיחה עם ריטה בוואטסאפ</Button>
      <Button variant="outline" onClick={() => setFriendOpen(true)} className="gap-2"><Users className="h-4 w-4" />הדגמה לחבר</Button>
      <Button variant="outline" disabled={busy} onClick={() => void replay()} className="gap-2"><PlayCircle className="h-4 w-4" />בדיקת ההקלטה בחיבור הקיים</Button>
    </CardContent>
    </CollapsibleContent>
    </Collapsible>
    <Dialog open={!!waLink} onOpenChange={open => { if (!open) setWaLink(null); }}>
      <DialogContent dir="rtl" className="w-[calc(100%-2rem)]">
        <DialogHeader><DialogTitle>שיחה עם ריטה בוואטסאפ</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">אם וואטסאפ לא נפתח, אפשר לפתוח את הקישור ישירות או להעתיק אותו.</p>
        {waLink && <div className="flex flex-wrap gap-2">
          <Button asChild className="gap-2"><a href={waLink} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />פתיחת וואטסאפ</a></Button>
          <Button variant="outline" className="gap-2" onClick={() => { void navigator.clipboard.writeText(waLink).then(() => toast.success('הקישור הועתק'), () => toast.error('ההעתקה נכשלה')); }}><Copy className="h-4 w-4" />העתקת הקישור</Button>
        </div>}
      </DialogContent>
    </Dialog>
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
