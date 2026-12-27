import type { CampaignFollowup } from '@/lib/campaignFollowup';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, Send, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { WaCampaignStepper } from './WaCampaignStepper';
import { WaFeatureTile } from './waFeatureIcons';
import { WhatsAppSendDock } from './WhatsAppSendDock';
import { waCampaignCanOpenStep, waCampaignStep, waCampaignSwipe } from '@/lib/waCampaignNavigation';

type Props = {
  sessionKey: string;
  followup: CampaignFollowup;
  onFollowup: (value: CampaignFollowup) => void;
  destination: string;
  onDestination: (value: 'contacts' | 'paste') => void;
  recipients: ReactNode;
  count: number;
  body: string;
  ready: boolean;
  connected: boolean;
  onConnect: () => void;
  content: (step: number, onChoice: (mode: string) => void) => ReactNode;
  settings: ReactNode;
  cost: ReactNode;
  onSend: () => void;
  phase: 'compose' | 'sending' | 'done';
  result: ReactNode;
};

export function OfficialWaCampaignFlow(props: Props) {
  const [step, setStep] = useState(0);
  const [choice, setChoice] = useState('');
  const [reached, setReached] = useState(0);
  useEffect(() => { setReached(value => Math.max(value, step)); }, [step]);
  const [loaded, setLoaded] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const circles = useRef<HTMLDivElement>(null);
  // Content titles stick right under the four circles, with no gap for the text behind to show through.
  useEffect(() => {
    const el = circles.current; const host = el?.parentElement;
    if (!el || !host || typeof ResizeObserver === 'undefined') return;
    const sync = () => host.style.setProperty('--wa-steps-h', `${el.offsetHeight}px`);
    sync(); const observer = new ResizeObserver(sync); observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const slide = useRef<HTMLDivElement>(null);
  const entered = useRef(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const done = [!!props.destination, props.count > 0, !!choice, false];
  const pin = useCallback(() => {
    const point = anchor.current; const bar = circles.current; const content = slide.current; const main = point?.closest('main');
    if (!point || !bar || !content || !main) return;
    entered.current = true;
    const trial = document.getElementById('personal-wa-trial-bar');
    if (trial) trial.style.display = 'none';
    const dock = document.querySelector('.wa-campaign-send-dock')?.getBoundingClientRect().height ?? 80;
    content.style.minHeight = `${Math.max(120, main.clientHeight - bar.offsetHeight - dock - 16)}px`;
    content.style.paddingBottom = `${dock + 16}px`;
    main.scrollTo({ top: Math.max(0, point.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop), behavior: 'instant' });
  }, []);
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(`${props.sessionKey}:steps`) ?? 'null');
      if (saved && typeof saved === 'object' && 'step' in saved && typeof saved.step === 'number' && saved.step >= 0 && saved.step <= 3) setStep(saved.step);
      if (saved && typeof saved === 'object' && 'choice' in saved && typeof saved.choice === 'string') setChoice(saved.choice);
    } catch { /* optional storage */ }
    setLoaded(true);
  }, [props.sessionKey]);
  useEffect(() => {
    if (!loaded) return;
    try { sessionStorage.setItem(`${props.sessionKey}:steps`, JSON.stringify({ step, choice })); } catch { /* optional storage */ }
  }, [step, choice, loaded, props.sessionKey]);
  useEffect(() => {
    if (step === 0 && !entered.current) return;
    const frame = requestAnimationFrame(pin);
    window.addEventListener('resize', pin);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', pin); };
  }, [step, props.phase, pin]);
  const open = (target: number) => { pin(); if (waCampaignCanOpenStep(step, target, done)) setStep(target); };
  const missing = !props.destination ? { text: 'יש לבחור למי שולחים', step: 0 } : !props.count ? { text: props.destination === 'contacts' ? 'יש לבחור לפחות לקוח אחד' : 'יש להזין לפחות מספר תקין אחד', step: 1 } : !choice ? { text: 'יש לבחור מה שולחים', step: 2 } : !props.ready ? { text: 'יש להשלים תוכן מאושר ולוודא שהחיבור והמחיר זמינים', step: 3 } : null;
  const report = props.phase !== 'compose';
  // Back goes one step back; next appears only for a step already seen whose minimum is met, never beside the recipients continue button.
  const prev = step > 0 ? () => { pin(); setStep(step - 1); } : undefined;
  const next = step < 3 && step !== 1 && reached > step && waCampaignCanOpenStep(step, step + 1, done) ? () => { pin(); setStep(step + 1); } : undefined;
  return <section dir="rtl" className="wa-campaign-controls mx-auto w-full max-w-3xl">
    <div ref={anchor} aria-hidden="true" />
    <div ref={circles} className="sticky top-0 z-30 -mx-[15px] bg-background px-[15px] pb-2 pt-[5px]">
      {report ? <h2 className="py-3 text-center font-bold">סיכום השליחה</h2> : <WaCampaignStepper onPrev={prev} onNext={next} steps={['יעד', 'נמענים', 'תוכן', 'שליחה']} current={step} done={done} hints={[props.destination === 'contacts' ? 'לקוחות' : props.destination ? 'אנשי קשר' : null, props.count ? String(props.count) : null]} onOpen={open} />}
    </div>
    <div ref={slide} className="min-w-0 space-y-4 px-1 pt-4" onTouchStart={event => { if (event.target instanceof HTMLElement && event.target.closest('input,textarea,[role="slider"]')) return; const first = event.touches[0]; if (first) touch.current = { x: first.clientX, y: first.clientY }; }} onTouchEnd={event => { const end = event.changedTouches[0]; const start = touch.current; touch.current = null; if (end && start) { const direction = waCampaignSwipe(start.x, start.y, end.clientX, end.clientY); if (direction) open(waCampaignStep(step, direction)); } }}>
      {report ? props.result : <>
        {/* Rita's WhatsApp is TORAFF's own line: there is nothing for the broker to connect. */}
        {step === 0 && <><h2 className="text-center text-[17px] font-bold">למי שולחים?</h2><div className="grid grid-cols-2 gap-3"><WaFeatureTile feature="clients" active={props.destination === 'contacts'} onClick={() => { props.onDestination('contacts'); setStep(1); }} /><WaFeatureTile feature="contacts" active={props.destination === 'paste'} onClick={() => { props.onDestination('paste'); setStep(1); }} /></div></>}
        {step === 1 && <div className="space-y-3 pt-[5px]">{props.recipients}</div>}
        <div className={step >= 2 ? '' : 'hidden'}>{props.content(step, mode => { setChoice(mode); setStep(3); })}</div>
        
        {step === 3 && props.ready && props.cost}
      </>}
    </div>
    <WhatsAppSendDock settings={props.settings} settingsEnabled settingsSheet settingsIcon="gear" settingsTitle="הגדרות">
      {!report && (step === 1 && props.count > 0 ? <Button variant="success" className="h-10 px-3 text-sm font-medium" onClick={() => setStep(2)}>נבחרו {props.count} והמשך</Button> : step === 3 && props.ready ? <Button variant="success" className="h-10 gap-2 px-3 text-sm font-medium" onClick={() => setConfirm(true)}><Send className="h-5 w-5" />שליחת הודעות ({props.count})</Button> : missing ? <Button variant="ghost" className="h-auto max-w-64 whitespace-normal !border-0 !bg-transparent !bg-none p-0 text-right text-sm !text-destructive !shadow-none" onClick={() => open(missing.step)}><ChevronUp className="h-4 w-4 shrink-0" />{missing.text}</Button> : null)}
    </WhatsAppSendDock>
    <Dialog open={confirm} onOpenChange={setConfirm}><DialogContent dir="rtl"><DialogHeader><DialogTitle>סיכום לפני שליחה</DialogTitle><DialogDescription>{props.count} הודעות בוואטסאפ של ריטה</DialogDescription></DialogHeader><p className="max-h-48 overflow-y-auto whitespace-pre-wrap">{props.body}</p>{props.cost}<DialogFooter className="flex-row justify-end"><Button variant="destructive" disabled={!props.ready} onClick={() => { setConfirm(false); props.onSend(); }}>אישור ושליחה</Button></DialogFooter></DialogContent></Dialog>
  </section>;
}