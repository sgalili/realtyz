import { useState } from 'react';
import { PhoneCall, MessageCircle, AudioLines, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { useCampaignPricing } from '@/hooks/useCampaignPricing';
import { formatCampaignCredits } from '@/lib/campaignServicePricing';
import { canEnableWhatsAppAction, whatsappActionPrice, type WhatsAppActions } from '@/lib/whatsappCampaignOptions';
import { Link } from '@/lib/router-compat';
import { IvrBroadcastPanel } from './IvrBroadcastPanel';
import { VoiceAgentPanel } from '@/components/calendar/VoiceAgentPanel';
import { usePersonalLanguage } from '@/i18n/personalLanguage';

const features = [
  { key: 'call', label: 'שיחה עם ריטה', icon: PhoneCall, description: 'ריטה משוחחת בטלפון. שיחה לנמען דורשת הסכמה מפורשת ונפרדת לאחר ההקלטה; בחירה כאן אינה אישור לחייג. אפשר להכין את הקול, השפה וברכת הפתיחה ולבדוק שיחה למספר המאומת שלך.' },
  { key: 'chat', label: 'שיחת וואטסאפ עם ריטה', icon: MessageCircle, description: 'ריטה משיבה לנמען שמתחיל שיחה בערוץ המקורי. מחוץ לחלון השירות של Meta נדרשת תבנית מאושרת. לא נשלחים קישור או הקלטה ללא הסכמה נפרדת.' },
  { key: 'ivr', label: 'הודעה מוקלטת של ריטה', icon: AudioLines, description: 'הקלטה טלפונית חד־כיוונית בקול ריטה, בקול אישי מאושר, בהקלטה או מקובץ. הנמענים, ההקלטה והעלות מאושרים בנפרד לפני השיגור. אין בכך אישור לשיחה נוספת.' },
] as const;
type Feature = typeof features[number];
export function WhatsAppRitaActions({ value, onChange, children }: { value: WhatsAppActions; onChange: (value: WhatsAppActions) => void; children?: React.ReactNode }) {
  const [pending, setPending] = useState<Feature | null>(null);
  const [expanded, setExpanded] = useState<Feature['key'] | null>(null);
  const [consent, setConsent] = useState(false);
  const { text } = usePersonalLanguage();
  const { data: prices = [], isError } = useCampaignPricing();
  const rate = pending ? whatsappActionPrice(pending.key, prices) : null;
  return <div className="space-y-3 pt-3">
    <div className="flex w-full flex-wrap items-center gap-2" dir="rtl">
      <div className="flex shrink-0 gap-2">{features.map(action => <Button key={action.key} type="button" variant="outline" size="icon" aria-label={action.label} title={action.label} aria-pressed={expanded === action.key} data-active={expanded === action.key} className="wa-rita-action h-10 w-10" onClick={() => {
        // Preparing a separate action never arms a campaign or locks its one-way send.
        onChange({ ...value, call: false, chat: false, ivr: false });
        if (expanded === action.key) { setExpanded(null); return; }
        setConsent(false); setPending(action);
        if (action.key === 'ivr') setExpanded('ivr');
      }}><action.icon className="h-5 w-5" /></Button>)}</div>
      <div className="min-w-0 flex-1 basis-40">{children}</div>
    </div>
    {expanded && <div className="space-y-3" aria-label={features.find(feature => feature.key === expanded)?.label}>
      <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{features.find(feature => feature.key === expanded)?.label}</h3><Button variant="ghost" size="icon" aria-label="סגירת אפשרויות ריטה" onClick={() => setExpanded(null)}><X className="h-4 w-4" /></Button></div>
      {expanded === 'ivr' && <IvrBroadcastPanel embedded />}
      {expanded === 'call' && <><p className="text-sm text-muted-foreground">שיחות לנמעני הקמפיין ממתינות להסכמה נפרדת לאחר ההקלטה. ההגדרות ושיחת הבדיקה למספר המאומת שלך זמינות כאן; שליחת WhatsApp אינה מפעילה חיוג.</p><VoiceAgentPanel /></>}
      {expanded === 'chat' && <p role="status" className="text-sm text-muted-foreground">מענה ריטה לנמעני הקמפיין עדיין אינו מחובר. ההודעה תישלח ללא מעקב אוטומטי; בחירה כאן אינה מפעילה שיחה.</p>}
    </div>}
    <Dialog open={!!pending} onOpenChange={open => { if (!open) setPending(null); }}><DialogContent dir="rtl" className="max-w-md"><DialogHeader><DialogTitle>{pending?.label}</DialogTitle><DialogDescription>{pending?.description}</DialogDescription></DialogHeader>
      <p className="text-sm">{rate && !isError ? `${formatCampaignCredits(rate.credits)} ל${rate.unit} לפי שימוש בפועל. העלות הכוללת תלויה בכמות ובמשך הפעולה.` : 'מחיר השירות אינו זמין כרגע; הפעלה חסומה עד לטעינת המחיר.'}</p>
      <label className="flex items-start gap-2 text-sm"><Checkbox checked={consent} onCheckedChange={checked => setConsent(checked === true)} /><span>{text({ male: 'קראתי את ההסבר ואני מסכים ל', female: 'קראתי את ההסבר ואני מסכימה ל', neutral: 'קראתי את ההסבר ואני מסכים ל' })}<Link to="/terms" className="underline">תנאי השימוש</Link> ול<Link to="/privacy" className="underline">מדיניות הפרטיות</Link>, כולל העלות והצורך בהסכמת הנמען.</span></label>
      <DialogFooter className="flex-row justify-between"><Button variant="outline" onClick={() => { setPending(null); setExpanded(null); }}>ביטול</Button><Button disabled={!canEnableWhatsAppAction(consent, rate, isError)} onClick={() => { if (!pending || !canEnableWhatsAppAction(consent, rate, isError)) return; setExpanded(pending.key); setPending(null); }}>המשך לאפשרויות</Button></DialogFooter>
    </DialogContent></Dialog>
  </div>;
}
