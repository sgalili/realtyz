import { useState } from 'react';
import { PhoneCall, MessageCircle, AudioLines } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { useCampaignPricing } from '@/hooks/useCampaignPricing';
import { formatCampaignCredits } from '@/lib/campaignServicePricing';
import { canEnableWhatsAppAction, whatsappActionPrice, type WhatsAppActions } from '@/lib/whatsappCampaignOptions';
import { Link } from '@/lib/router-compat';

const features = [
  { key: 'call', label: 'שיחה עם ריטה', icon: PhoneCall, channel: 'voice', description: 'ריטה מתקשרת לנמען לשיחה קצרה בנושא שנבחר. חיוג דורש הסכמה נפרדת ומפורשת של הנמען לאחר קבלת ההקלטה; בחירה כאן אינה אישור לחייג.' },
  { key: 'chat', label: 'שיחת וואטסאפ עם ריטה', icon: MessageCircle, channel: 'whatsapp', description: 'ריטה משיבה לנמען שמתחיל שיחה בערוץ המקורי. מחוץ לחלון השירות של Meta נדרשת תבנית מאושרת. לא נשלחים קישור או הקלטה ללא הסכמה נפרדת.' },
  { key: 'ivr', label: 'הודעה מוקלטת של ריטה', icon: AudioLines, channel: 'ivr', description: 'הודעה קולית בנושא שנבחר. שליחת הקלטה דורשת הסכמה מפורשת של הנמען; אינה מתירה שיחת טלפון או מעקב אוטומטי.' },
] as const;
type Feature = typeof features[number];
export function WhatsAppRitaActions({ value, onChange, children }: { value: WhatsAppActions; onChange: (value: WhatsAppActions) => void; children?: React.ReactNode }) {
  const [pending, setPending] = useState<Feature | null>(null);
  const [consent, setConsent] = useState(false);
  const { data: prices = [], isError } = useCampaignPricing();
  const rate = pending ? whatsappActionPrice(pending.key, prices) : null;
  return <div className="space-y-2">
    <div className="flex w-full items-center justify-between gap-2" dir="rtl">
      <div className="flex shrink-0 gap-2">{features.map(action => <Button key={action.key} type="button" variant="outline" size="icon" aria-label={action.label} title={action.label} aria-pressed={value[action.key]} data-active={value[action.key]} className="wa-rita-action h-10 w-10" onClick={() => { if (value[action.key]) onChange({ ...value, [action.key]: false }); else { setConsent(false); setPending(action); } }}><action.icon className="h-5 w-5" /></Button>)}</div>
      {children}
    </div>
    {(value.call || value.chat || value.ivr) && <><Input value={value.topic} onChange={event => onChange({ ...value, topic: event.target.value })} placeholder="נושא השיחה עם ריטה" maxLength={1000} /><p role="alert" className="text-sm text-destructive">פעולות ריטה בקמפיין עדיין אינן זמינות לביצוע. לשליחה חד־כיוונית יש לכבות אותן.</p></>}
    <Dialog open={!!pending} onOpenChange={open => { if (!open) setPending(null); }}><DialogContent dir="rtl" className="max-w-md"><DialogHeader><DialogTitle>{pending?.label}</DialogTitle><DialogDescription>{pending?.description}</DialogDescription></DialogHeader>
      <p className="text-sm">{rate && !isError ? `${formatCampaignCredits(rate.credits)} ל${rate.unit} לפי שימוש בפועל. העלות הכוללת תלויה בכמות ובמשך הפעולה.` : 'מחיר השירות אינו זמין כרגע; הפעלה חסומה עד לטעינת המחיר.'}</p>
      <p className="text-sm text-muted-foreground">הביצוע בקמפיינים עדיין אינו זמין. הסכמה זו אינה הסכמת הנמען ולא תפעיל שליחה או חיוג.</p>
      <label className="flex items-start gap-2 text-sm"><Checkbox checked={consent} onCheckedChange={checked => setConsent(checked === true)} /><span>קראתי את ההסבר ואני מסכים/ה ל<Link to="/terms" className="underline">תנאי השימוש</Link> ול<Link to="/privacy" className="underline">מדיניות הפרטיות</Link>, כולל העלות והצורך בהסכמת הנמען.</span></label>
      <DialogFooter className="flex-row justify-between"><Button variant="outline" onClick={() => setPending(null)}>ביטול</Button><Button disabled={!canEnableWhatsAppAction(consent, rate, isError)} onClick={() => { if (!pending || !canEnableWhatsAppAction(consent, rate, isError)) return; onChange({ ...value, [pending.key]: true }); setPending(null); }}>אישור בחירה</Button></DialogFooter>
    </DialogContent></Dialog>
  </div>;
}
