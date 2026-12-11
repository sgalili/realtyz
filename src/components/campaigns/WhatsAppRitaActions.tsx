import { useEffect, useState, cloneElement, isValidElement, type ReactNode } from 'react';
import { RITA_ACTION_EVENT, type RitaActionKey } from '@/lib/whatsappRitaActionEvents';
import { PhoneCall, MessageCircle, AudioLines, ArrowRight } from 'lucide-react';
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
import { useAuth } from '@/hooks/useAuth';
import { useUserRole } from '@/hooks/useUserRole';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { canShowCampaignCallTechnicalDetails } from '@/lib/waCallPreparation';

const features = [
  { key: 'call', label: 'הזמנה לשיחת טלפון עם ריטה', shortLabel: 'שיחה', icon: PhoneCall, description: 'מכינים את ההזמנה ואת נושא השיחה לריטה.' },
  { key: 'ivr', label: 'הודעה מוקלטת של ריטה', shortLabel: 'IVR', icon: AudioLines, description: 'בחירת קול של ריטה, העלאת קובץ אודיו או הקלטה מהמיקרופון. אפשר לשלב כמה אפשרויות.' },
  { key: 'chat', label: 'שיחת וואטסאפ עם ריטה', shortLabel: 'וואטסאפ', icon: MessageCircle, description: 'ריטה משיבה לנמען שמתחיל שיחה בערוץ המקורי. מחוץ לחלון השירות של Meta נדרשת תבנית מאושרת.' },
] as const;
type Feature = typeof features[number];

export function WhatsAppRitaActions({ value, onChange, sendAction, settings, settingsEnabled, settingsSheet = false, settingsTitle, cost, validationErrors = [], ivrFooter, beforeSettings, settingsIcon, hint }: { hint?: ReactNode; settingsIcon?: 'clock' | 'gear'; beforeSettings?: ReactNode; ivrFooter?: ReactNode; value: WhatsAppActions; onChange: (value: WhatsAppActions) => void; sendAction: ReactNode; settings?: ReactNode; settingsEnabled?: boolean; settingsSheet?: boolean; settingsTitle?: string; cost?: ReactNode; validationErrors?: string[] }) {
  const [pending, setPending] = useState<Feature | null>(null);
  const [expanded, setExpanded] = useState<Feature['key'] | null>(null);
  const [consent, setConsent] = useState(false);
  // Consent is remembered for this campaign form only; a new campaign mounts a fresh component.
  const [accepted, setAccepted] = useState<Set<Feature['key']>>(() => new Set());
  const [validationAttempt, setValidationAttempt] = useState(0);
  const [validationMessage, setValidationMessage] = useState('');
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);
  const { text } = usePersonalLanguage();
  const { user } = useAuth();
  const { isSuperAdmin, fetched } = useUserRole();
  const simulation = usePublicWorkspace();
  const showTechnical = canShowCampaignCallTechnicalDetails(!!user, !!simulation, fetched, isSuperAdmin);
  const { data: prices = [], isError } = useCampaignPricing();
  const open = (key: RitaActionKey) => {
    if (key === 'close') { setExpanded(null); setPending(null); setValidationMessage(''); setValidationAttempt(0); return; }
    // Preparation never arms recipient follow-ups or locks the ordinary one-way send.
    onChange({ ...value, call: false, chat: false, ivr: false });
    const action = features.find(item => item.key === key);
    if (!action) return;
    if (key === 'call') { setPending(null); setExpanded('call'); return; }
    if (accepted.has(key)) { setExpanded(key); return; }
    setConsent(false); setLegal(null); setPending(action);
  };
  useEffect(() => {
    const listener = (event: Event) => open((event as CustomEvent<RitaActionKey>).detail);
    window.addEventListener(RITA_ACTION_EVENT, listener);
    return () => window.removeEventListener(RITA_ACTION_EVENT, listener);
  });
  const guardedSend = isValidElement<{ disabled?: boolean; onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void; 'aria-disabled'?: boolean }>(sendAction) ? cloneElement(sendAction, {
    disabled: false,
    'aria-disabled': sendAction.props.disabled,
    onClick: event => {
      if (sendAction.props.disabled) {
        setValidationAttempt(value => value + 1);
        const errors = validationErrors.length ? validationErrors : ['יש להשלים את התוכן, לבחור נמענים ולוודא שהחיבור זמין לפני שליחה.'];
        setValidationMessage(errors.join(' '));
        window.dispatchEvent(new CustomEvent('toraff:wa-validate'));
        document.querySelectorAll<HTMLElement>('.wa-campaign-controls [role="combobox"], .wa-campaign-controls textarea').forEach(el => {
          const empty = el instanceof HTMLTextAreaElement ? !el.value.trim() : !!el.querySelector('[data-placeholder]');
          el.dataset['waInvalid'] = String(empty);
          if (empty) el.addEventListener('focus', () => { el.dataset['waInvalid'] = 'false'; }, { once: true });
        });
        return;
      }
      setValidationMessage(''); sendAction.props.onClick?.(event);
    },
  }) : sendAction;
  const rate = pending ? whatsappActionPrice(pending.key, prices) : null;
  const callRate = whatsappActionPrice('call', prices);
  return <>
    {expanded === 'call' && <section aria-label="הזמנה לשיחת טלפון עם ריטה" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      <span className="font-semibold">{callRate && !isError ? `${formatCampaignCredits(callRate.credits)} ל${callRate.unit}` : 'המחיר אינו זמין כרגע'}</span>
      <nav aria-label="מידע ותנאים" className="flex flex-wrap items-center gap-2 text-foreground"><a href="/terms" target="_blank" rel="noreferrer" className="underline underline-offset-4">תנאי שימוש</a><a href="/privacy" target="_blank" rel="noreferrer" className="underline underline-offset-4">מדיניות פרטיות</a><a href="/pricing" target="_blank" rel="noreferrer" className="underline underline-offset-4">מחירים</a></nav>
      <Button type="button" variant="success" disabled={!callRate || isError} onClick={() => { setAccepted(keys => new Set(keys).add('call')); setExpanded(null); }}>אישור והמשך</Button>
    </section>}
    {expanded === 'ivr' ? <div className="space-y-2" aria-label="הודעה מוקלטת"><CompactIvrStrip validationAttempt={validationAttempt} />{ivrFooter}</div> : expanded === 'call' && showTechnical && <section className="space-y-3 rounded-md border-2 border-destructive p-3" aria-label="הגדרות שיחה טכניות למנהל על">
      <p className="font-semibold text-destructive">הגדרות שיחה טכניות · מנהל על בלבד</p>
      <VoiceAgentPanel />
    </section>}
    <WhatsAppSendDock {...(settingsIcon ? { settingsIcon } : {})} beforeSettings={beforeSettings} settings={settings} settingsEnabled={settingsEnabled} settingsSheet={settingsSheet} settingsTitle={settingsTitle} summary={hint !== undefined ? hint : validationMessage ? <p role="alert" className="text-sm text-destructive">{validationMessage}</p> : undefined}>{guardedSend}</WhatsAppSendDock>
    <Dialog open={!!pending} onOpenChange={open => { if (!open) { setPending(null); setLegal(null); } }}><DialogContent dir="rtl" className={legal ? 'max-h-[85dvh] max-w-2xl overflow-y-auto' : 'max-w-md'}>
      {legal ? <>
        <div className="sticky top-0 z-10 -mx-6 -mt-6 flex items-center bg-background px-3 py-2"><Button type="button" variant="ghost" className="gap-1 text-[17px]" onClick={() => setLegal(null)}><ArrowRight className="h-4 w-4" />חזרה</Button></div>
        {legal === 'terms' ? <Terms embedded /> : <PrivacyPolicy />}
      </> : <>
      <DialogHeader><DialogTitle className="inline-flex items-center gap-2">{pending && <pending.icon className="h-5 w-5 shrink-0 text-success" aria-hidden="true" />}{pending?.label}</DialogTitle><DialogDescription>{pending?.description}</DialogDescription></DialogHeader>
      <p className="text-sm">{rate && !isError ? `${formatCampaignCredits(rate.credits)} ל${rate.unit} לפי שימוש בפועל.` : 'מחיר השירות אינו זמין כרגע; הפעלה חסומה עד לטעינת המחיר.'}</p>
      <label className="flex items-start gap-2 text-sm"><Checkbox checked={consent} onCheckedChange={checked => setConsent(checked === true)} /><span>{text({ male: 'קראתי את ההסבר ואני מסכים ל', female: 'קראתי את ההסבר ואני מסכימה ל', neutral: 'קראתי את ההסבר ואני מסכים ל' })}<button type="button" className="font-semibold text-primary underline decoration-2 underline-offset-4 hover:text-primary/80" onClick={event => { event.preventDefault(); setLegal('terms'); }}>תנאי השימוש</button> ול<button type="button" className="font-semibold text-primary underline decoration-2 underline-offset-4 hover:text-primary/80" onClick={event => { event.preventDefault(); setLegal('privacy'); }}>מדיניות הפרטיות</button>, כולל העלות המוצגת.</span></label>
      <DialogFooter className="flex-row justify-between"><Button variant="outline" onClick={() => { setPending(null); setExpanded(null); }}>ביטול</Button><Button disabled={!canEnableWhatsAppAction(consent, rate, isError)} onClick={() => { if (!pending || !canEnableWhatsAppAction(consent, rate, isError)) return; const key = pending.key; setAccepted(keys => new Set(keys).add(key)); setExpanded(key); setPending(null); }}>אישור והמשך</Button></DialogFooter>
      </>}
    </DialogContent></Dialog>
  </>;
}
