import { SmsIcon } from '@/components/icons/SmsIcon';
// Reusable share control for property results — cards, table rows, preview
// dialog and batch selection all mint the same secure landing-page link.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from '@/lib/router-compat';
import { motion, AnimatePresence } from 'framer-motion';
import { useAppMode } from '@/hooks/useAppMode';
import { useUserRole } from '@/hooks/useUserRole';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Share2, MessageCircle, Copy, Loader2, Smartphone, Mail, ExternalLink, Megaphone } from 'lucide-react';
import { toast } from 'sonner';
import type { UnifiedResult } from '@/lib/propertySearch';
import { shareProperties, mintShareUrlForResult, prepareCampaignListingIds, type ShareMode } from '@/lib/propertyShare';
import { WhatsAppShareComposer } from './WhatsAppShareComposer';
import { useMetaWaTemplates } from '@/hooks/useMetaWaTemplates';
import { shortShareUrl } from '@/lib/shortShareLink';
import { propertyShareTemplate, type PreparedPropertyShare } from '@/lib/propertyShareTemplate';
import { withShareUtm } from '@/lib/shareTracking';
import { showInventoryComingSoon, inventoryToolLocked } from '@/lib/inventoryCollection';

/** Rotating status lines shown while a share is being dispatched. */
const SEND_STATUS_MESSAGES = [
  'מעבד נתונים...',
  'שולח הודעה דרך הערוץ הרשמי...',
  'מוודא הגעה...',
];

/** Scrolling status ticker with a spinner, used during the sending state. */
function SendingStatusTicker() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setIndex((prev) => (prev + 1) % SEND_STATUS_MESSAGES.length), 1800);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="flex h-7 items-center gap-2 overflow-hidden text-base text-muted-foreground">
      <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
      <div className="relative h-7 flex-1 overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.span
            key={index}
            initial={{ y: 18, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -18, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="absolute inset-0 flex items-center"
          >
            {SEND_STATUS_MESSAGES[index]}
          </motion.span>
        </AnimatePresence>
      </div>
    </div>
  );
}

export function PropertyShareMenu({
  results,
  iconOnly = false,
  size = 'sm',
  variant = 'outline',
  label = 'שתף',
  className,
  disabled,
  hidePublish = true,
  open,
  onOpenChange,
  hideTrigger = false,
  hideOpenPage = false,
  inline = false,
}: {
  results: UnifiedResult[];
  iconOnly?: boolean;
  size?: 'sm' | 'default' | 'icon';
  variant?: 'outline' | 'default' | 'ghost' | 'secondary';
  label?: string;
  className?: string;
  disabled?: boolean;
  /** Hides the "פרסום ברשתות" item (used where a dedicated campaign button already exists). */
  hidePublish?: boolean;
  /** Controlled open state — lets a parent menu item open this menu. */
  open?: boolean;
  onOpenChange?: (v: boolean) => void;
  /** Hides the built-in trigger button (use with controlled open). */
  hideTrigger?: boolean;
  /** Hides the "פתח דף" item (used where a standalone open-page button exists). */
  hideOpenPage?: boolean;
  /** Inside a toolbar panel: channel chips and the form in place, no menu and no popup. */
  inline?: boolean;
}) {
  const navigate = useNavigate();
  const { isPartnerMode } = useAppMode();
  const { isAffiliateOnly } = useUserRole();
  const [busy, setBusy] = useState(false);
  const [recipientMode, setRecipientMode] = useState<Exclude<ShareMode, 'copy'> | null>(inline ? 'whatsapp' : null);
  const [recipientName, setRecipientName] = useState('');
  const [recipientValue, setRecipientValue] = useState('');
  const [prepared, setPrepared] = useState<PreparedPropertyShare[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [prepareError, setPrepareError] = useState('');
  const { data: templates, isLoading: templatesLoading, error: templateError } = useMetaWaTemplates(recipientMode === 'whatsapp');
  const readyMessage = useMemo(() => propertyShareTemplate(templates ?? [], prepared, recipientName), [templates, prepared, recipientName]);
  const resultScope = results.map(r => r.localId || r.key).join('|');
  useEffect(() => {
    if (recipientMode !== 'whatsapp') return;
    let cancelled = false;
    setPrepared([]);
    setPrepareError('');
    setPreparing(true);
    // Always a short, tracked link, never the long share URL.
    Promise.all(results.map(async r => ({ r, url: await shortShareUrl(withShareUtm(await mintShareUrlForResult(r), 'whatsapp'), r.city ? `נכס ${r.city}` : 'נכס') })))
      .then(items => { if (!cancelled) setPrepared(items); })
      .catch(() => { if (!cancelled) setPrepareError('לא ניתן להכין את קישור הנכס. יש לפתוח את השיתוף מחדש.'); })
      .finally(() => { if (!cancelled) setPreparing(false); });
    return () => { cancelled = true; };
  }, [recipientMode, resultScope]);
  const count = results.length;

  const closeDialog = () => {
    if (inline) { onOpenChange?.(false); setRecipientName(''); setRecipientValue(''); return; }
    setRecipientMode(null);
    setRecipientName('');
    setRecipientValue('');
    setPrepared([]);
  };

  const run = async (mode: ShareMode) => {
    // WhatsApp sends go out strictly through the official Meta API with a
    // pre-approved template — never the personal app or a wa.me link.
    if (mode === 'whatsapp' && !readyMessage) {
      toast.error('הודעת השיתוף אינה מוכנה לשליחה');
      return false;
    }
    setBusy(true);
    try {
      await shareProperties(results, mode, recipientMode ? {
        name: recipientName,
        phone: recipientMode === 'email' ? null : recipientValue,
        email: recipientMode === 'email' ? recipientValue : null,
      } : null, mode === 'whatsapp' ? readyMessage?.selection : null, mode === 'whatsapp' ? prepared : undefined);
      if (mode === 'copy') toast.success(count > 1 ? 'הפרטים הועתקו' : 'הקישור הועתק');
      else toast.success('השיתוף נשלח ותועד');
      closeDialog();
      return true;
    } catch (e: any) {
      toast.error(e?.message ?? 'יצירת קישור השיתוף נכשלה');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const openPage = async () => {
    if (count !== 1) return;
    setBusy(true);
    try {
      const url = await mintShareUrlForResult(results[0]);
      window.open(url, '_blank', 'width=1200,height=800,noopener,noreferrer');
      toast.success('הדף נפתח בלשונית חדשה');
    } catch (e: any) {
      toast.error(e?.message ?? 'פתיחת דף הנכס נכשלה');
    } finally {
      setBusy(false);
    }
  };

  const publishToSocial = async () => {
    if (showInventoryComingSoon('facebook')) return;
    setBusy(true);
    try {
      const ids = await prepareCampaignListingIds(results);
      const params = new URLSearchParams({
        tab: 'create',
        channel: 'facebook',
        properties: ids.join(','),
        listing: ids[0],
        fresh: '1',
      });
      navigate(`${isPartnerMode || isAffiliateOnly ? '/posts' : '/campaigns'}?${params.toString()}`);
    } catch (e: any) {
      toast.error(e?.message ?? 'הכנת הנכס לפרסום ברשתות נכשלה');
    } finally {
      setBusy(false);
    }
  };

  const formBody = <>
        <div className="space-y-3 py-2">
          <div><Input id="share-recipient-name" aria-label="שם" placeholder="שם" className="text-base" value={recipientName} onChange={(event) => setRecipientName(event.target.value)} /></div>
          <div>
            <Input id="share-recipient-value" aria-label={recipientMode === 'email' ? 'אימייל' : 'טלפון'} placeholder={recipientMode === 'email' ? 'אימייל' : 'טלפון'} type={recipientMode === 'email' ? 'email' : 'tel'} inputMode={recipientMode === 'email' ? 'email' : 'tel'} className="text-base" value={recipientValue} onChange={(event) => setRecipientValue(event.target.value)} />
          </div>
          {recipientMode === 'whatsapp' && <WhatsAppShareComposer prepared={prepared} preparing={preparing || templatesLoading} recipientName={recipientName} recipientPhone={recipientValue}
            officialPreview={readyMessage?.preview ?? null}
            officialUnavailable={readyMessage ? null : prepareError || (templateError ? 'לא ניתן לטעון את תבנית הוואטסאפ הרשמי. אפשר לשלוח מהוואטסאפ שלך.' : 'תבנית שיתוף נכס מאושרת אינה זמינה כרגע. אפשר לשלוח מהוואטסאפ שלך.')}
            onSendOfficial={() => run('whatsapp')} onDone={closeDialog} />}
        </div>
        {busy && <SendingStatusTicker />}
        {recipientMode !== 'whatsapp' && <>
        <div className="flex flex-row items-center justify-between gap-2 pt-1">
          <Button variant="outline" onClick={closeDialog}>ביטול</Button>
          <Button disabled={busy || !recipientValue.trim()} onClick={() => recipientMode && void run(recipientMode)}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'שליחה'}</Button>
        </div>
        </>}
  </>;
  if (inline) {
    const chips: Array<[Exclude<ShareMode, 'copy'>, string]> = [['whatsapp', 'וואטסאפ'], ['sms', 'SMS'], ['email', 'אימייל']];
    return <div dir="rtl" className="space-y-2 p-3">
      <div role="radiogroup" aria-label="ערוץ השיתוף" className="flex flex-wrap gap-2">
        {chips.map(([mode, text]) => <button key={mode} type="button" role="radio" aria-checked={recipientMode === mode} onClick={() => setRecipientMode(mode)} className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${recipientMode === mode ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:bg-muted'}`}>{text}</button>)}
        <button type="button" onClick={() => void run('copy')} className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm font-semibold text-muted-foreground hover:bg-muted"><Copy className="h-4 w-4" />קישור</button>
      </div>
      {formBody}
    </div>;
  }

  return (
    <>
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          size={iconOnly ? 'icon' : size}
          variant={variant}
          disabled={disabled || busy || count === 0}
          onClick={(e) => e.stopPropagation()}
          aria-label={iconOnly ? 'שתף נכס' : undefined}
          title="שתף נכס עם מתעניין"
          className={`gap-1.5 ${iconOnly ? 'h-8 w-8' : ''} ${hideTrigger ? 'pointer-events-none absolute inset-0 !h-full !w-full opacity-0' : ''} ${className ?? ''}`}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Share2 className="h-3.5 w-3.5" />}
          {!iconOnly && <span>{count > 1 ? `${label} (${count})` : label}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="bottom" className="w-48" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel className="text-xs">
          {count > 1 ? `שיתוף ${count} נכסים` : 'שיתוף נכס'}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {!hidePublish && (
          <>
            <DropdownMenuItem onSelect={() => void publishToSocial()} className="gap-2 text-sm">
              <Megaphone className="h-4 w-4" /> פרסום ברשתות{inventoryToolLocked('facebook') && <span className="ms-auto text-xs text-muted-foreground">בקרוב</span>}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem onSelect={() => setRecipientMode('whatsapp')} className="gap-2 text-sm">
          <MessageCircle className="h-4 w-4" /> וואטסאפ
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setRecipientMode('sms')} className="gap-2 text-sm">
          <SmsIcon className="h-4 w-4" /> SMS
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setRecipientMode('email')} className="gap-2 text-sm">
          <Mail className="h-4 w-4" /> אימייל
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => run('copy')} className="gap-2 text-sm">
          <Copy className="h-4 w-4" /> העתק קישור
        </DropdownMenuItem>
        {count === 1 && !hideOpenPage && (
          <DropdownMenuItem onSelect={() => void openPage()} className="gap-2 text-sm">
            <ExternalLink className="h-4 w-4" /> פתח דף
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
    <Dialog open={recipientMode !== null} onOpenChange={(open) => { if (!open) closeDialog(); }}>
      <DialogContent dir="rtl" className="max-h-[94dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader><DialogTitle className="text-right text-xl">{recipientMode === 'whatsapp' ? 'שיתוף נכס בוואטסאפ' : 'פרטי מקבל/ת השיתוף'}</DialogTitle></DialogHeader>
        {formBody}
      </DialogContent>
    </Dialog>
    </>
  );
}
