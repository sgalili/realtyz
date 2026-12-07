import { useEffect, useState, type ReactNode } from 'react';
import { Textarea } from '@/components/ui/textarea';
import { RITA_ACTION_EVENT, type RitaActionKey } from '@/lib/whatsappRitaActionEvents';
import { PhoneCall, MessageCircle, AudioLines, X, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { useCampaignPricing } from '@/hooks/useCampaignPricing';
import { formatCampaignCredits } from '@/lib/campaignServicePricing';
import { canEnableWhatsAppAction, whatsappActionPrice, type WhatsAppActions } from '@/lib/whatsappCampaignOptions';
import Terms from '@/pages/Terms';
import PrivacyPolicy from '@/pages/PrivacyPolicy';
import { CompactIvrStrip } from './CompactIvrStrip';
import { VoiceAgentPanel } from '@/components/calendar/VoiceAgentPanel';
import { usePersonalLanguage } from '@/i18n/personalLanguage';
import { WhatsAppSendDock } from './WhatsAppSendDock';

const features = [
  { key: 'call', label: 'שיחה עם ריטה', shortLabel: 'שיחה', icon: PhoneCall, description: 'ריטה משוחחת בטלפון. שיחה לנמען דורשת הסכמה מפורשת ונפרדת לאחר ההקלטה; בחירה כאן אינה אישור לחייג. אפשר להכין את הקול, השפה וברכת הפתיחה ולבדוק שיחה למספר המאומת שלך.' },
  { key: 'ivr', label: 'הודעה מוקלטת של ריטה', shortLabel: 'IVR', icon: AudioLines, description: 'בחירת קול של ריטה, העלאת קובץ אודיו או הקלטה מהמיקרופון. אפשר לשלב כמה אפשרויות.' },
  { key: 'chat', label: 'שיחת וואטסאפ עם ריטה', shortLabel: 'וואטסאפ', icon: MessageCircle, description: 'ריטה משיבה לנמען שמתחיל שיחה בערוץ המקורי. מחוץ לחלון השירות של Meta נדרשת תבנית מאושרת. לא נשלחים קישור או הקלטה ללא הסכמה נפרדת.' },
] as const;
type Feature = typeof features[number];

export function WhatsAppRitaActions({ value, onChange, sendAction, settings, cost }: { value: WhatsAppActions; onChange: (value: WhatsAppActions) => void; sendAction: ReactNode; settings?: ReactNode; cost?: ReactNode }) {
  const [pending, setPending] = useState<Feature | null>(null);
  const [expanded, setExpanded] = useState<Feature['key'] | null>(null);
  const [consent, setConsent] = useState(false);
  // Consent is remembered for this campaign form only; a new campaign mounts a fresh component.
  const [accepted, setAccepted] = useState<Set<Feature['key']>>(() => new Set());
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);
  const { text } = usePersonalLanguage();
  const { data: prices = [], isError } = useCampaignPricing();
  const [ivrText, setIvrText] = useState('');
  const open = (key: RitaActionKey) => {
    // Preparation never arms recipient follow-ups or locks the ordinary one-way send.
    onChange({ ...value, call: false, chat: false, ivr: false });
    const action = features.find(item => item.key === key);
    if (!action) return;
    if (accepted.has(key)) { setExpanded(key); return; }
    setConsent(false); setLegal(null); setPending(action);
  };
  useEffect(() => {
    const listener = (event: Event) => open((event as CustomEvent<RitaActionKey>).detail);
    window.addEventListener(RITA_ACTION_EVENT, listener);
    return () => window.removeEventListener(RITA_ACTION_EVENT, listener);
  });
  const rate = pending ? whatsappActionPrice(pending.key, prices) : null;
  return <>
    {expanded === 'ivr' ? <div className="space-y-2" aria-label="הודעה מוקלטת"><CompactIvrStrip /><Textarea dir="rtl" rows={2} value={ivrText} onChange={event => setIvrText(event.target.value)} placeholder="הודעת טקסט קצרה שתצורף להקלטה (לא חובה)" maxLength={500} /></div> : expanded && <div className="space-y-3 py-3" aria-label={features.find(feature => feature.key === expanded)?.label}>
      <div className="flex items-center justify-between gap-2">{(() => { const feature = features.find(item => item.key === expanded); if (!feature) return null; const Icon = feature.icon; return <h3 className="inline-flex min-w-0 items-center gap-2 font-semibold"><Icon className="h-5 w-5 shrink-0 text-success" aria-hidden="true" /><span className="truncate">{feature.label}</span></h3>; })()}<Button variant="ghost" size="icon" aria-label="סגירת אפשרויות ריטה" onClick={() => setExpanded(null)}><X className="h-4 w-4" /></Button></div>
      {expanded === 'call' && <><p className="text-sm text-muted-foreground">שיחות לנמעני הקמפיין ממתינות להסכמה נפרדת לאחר ההקלטה. ההגדרות ושיחת הבדיקה למספר המאומת שלך זמינות כאן; שליחת WhatsApp אינה מפעילה חיוג.</p><VoiceAgentPanel /></>}
      {expanded === 'chat' && <p role="status" className="text-sm text-muted-foreground">כתבו את הודעת הפתיחה בשדה ההודעה. לנמענים ללא חלון שיחה פעיל של 24 שעות, בחרו גם תבנית Meta מאושרת שתישלח במקומה.</p>}
    </div>}
    {settings}
    {cost}
    <WhatsAppSendDock>{sendAction}</WhatsAppSendDock>
    <Dialog open={!!pending} onOpenChange={open => { if (!open) { setPending(null); setLegal(null); } }}><DialogContent dir="rtl" className={legal ? 'max-h-[85dvh] max-w-2xl overflow-y-auto' : 'max-w-md'}>
      {legal ? <>
        <div className="sticky top-0 z-10 -mx-6 -mt-6 flex items-center bg-background px-3 py-2"><Button type="button" variant="ghost" className="gap-1 text-[17px]" onClick={() => setLegal(null)}><ArrowRight className="h-4 w-4" />חזרה</Button></div>
        {legal === 'terms' ? <Terms embedded /> : <PrivacyPolicy />}
      </> : <>
      <DialogHeader><DialogTitle className="inline-flex items-center gap-2">{pending && <pending.icon className="h-5 w-5 shrink-0 text-success" aria-hidden="true" />}{pending?.label}</DialogTitle><DialogDescription>{pending?.description}</DialogDescription></DialogHeader>
      <p className="text-sm">{rate && !isError ? `${formatCampaignCredits(rate.credits)} ל${rate.unit} לפי שימוש בפועל.` : 'מחיר השירות אינו זמין כרגע; הפעלה חסומה עד לטעינת המחיר.'}</p>
      <label className="flex items-start gap-2 text-sm"><Checkbox checked={consent} onCheckedChange={checked => setConsent(checked === true)} /><span>{text({ male: 'קראתי את ההסבר ואני מסכים ל', female: 'קראתי את ההסבר ואני מסכימה ל', neutral: 'קראתי את ההסבר ואני מסכים ל' })}<button type="button" className="font-semibold text-primary underline decoration-2 underline-offset-4 hover:text-primary/80" onClick={event => { event.preventDefault(); setLegal('terms'); }}>תנאי השימוש</button> ול<button type="button" className="font-semibold text-primary underline decoration-2 underline-offset-4 hover:text-primary/80" onClick={event => { event.preventDefault(); setLegal('privacy'); }}>מדיניות הפרטיות</button>, כולל העלות והצורך בהסכמת הנמען.</span></label>
      <DialogFooter className="flex-row justify-between"><Button variant="outline" onClick={() => { setPending(null); setExpanded(null); }}>ביטול</Button><Button disabled={!canEnableWhatsAppAction(consent, rate, isError)} onClick={() => { if (!pending || !canEnableWhatsAppAction(consent, rate, isError)) return; const key = pending.key; setAccepted(keys => new Set(keys).add(key)); setExpanded(key); setPending(null); }}>אישור והמשך</Button></DialogFooter>
      </>}
    </DialogContent></Dialog>
  </>;
}
