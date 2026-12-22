import { SmsIcon } from '@/components/icons/SmsIcon';
// Reusable share control for property results — cards, table rows, preview
// dialog and batch selection all mint the same secure landing-page link.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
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
import { Share2, MessageCircle, Copy, Loader2, Smartphone, Mail, ExternalLink, Megaphone, Link2, UserSearch, Send } from 'lucide-react';
import { WhatsAppIcon } from './WhatsAppIcon';
import { GmailIcon } from './share/ShareChannelIcons';
import { ShareLinkPanel } from './share/ShareLinkPanel';
import { ShareExistingClient } from './share/ShareExistingClient';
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
  const [inlineTab, setInlineTab] = useState<'whatsapp' | 'sms' | 'email' | 'client' | 'link'>('whatsapp');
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

  const composer = <WhatsAppShareComposer prepared={prepared} preparing={preparing || templatesLoading} recipientName={recipientName} recipientPhone={recipientValue}
            officialPreview={readyMessage?.preview ?? null} stickySend={inline}
            officialUnavailable={readyMessage ? null : prepareError || (templateError ? 'לא ניתן לטעון את תבנית הוואטסאפ של ריטה. אפשר לשלוח מהוואטסאפ שלך.' : 'הודעת שיתוף נכס מהוואטסאפ של ריטה אינה זמינה כרגע. אפשר לשלוח מהוואטסאפ שלך.')}
            onSendOfficial={() => run('whatsapp')} onDone={closeDialog} />;
  const formBody = <>
        <div className="space-y-3 py-2">
          <div><Input id="share-recipient-name" aria-label="שם" placeholder="שם" className="text-base" value={recipientName} onChange={(event) => setRecipientName(event.target.value)} /></div>
          <div>
            <Input id="share-recipient-value" aria-label={recipientMode === 'email' ? 'אימייל' : 'טלפון'} placeholder={recipientMode === 'email' ? 'אימייל' : 'טלפון'} type={recipientMode === 'email' ? 'email' : 'tel'} inputMode={recipientMode === 'email' ? 'email' : 'tel'} className="text-base" value={recipientValue} onChange={(event) => setRecipientValue(event.target.value)} />
          </div>
          {recipientMode === 'whatsapp' && composer}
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
    // Each channel with its own mark: WhatsApp's logo, SMS, Gmail, an existing client and the link itself.
    const tabs: Array<['whatsapp' | 'sms' | 'email' | 'client' | 'link', string, ReactNode]> = [
      ['whatsapp', 'וואטסאפ', <WhatsAppIcon className="h-[18px] w-[18px] text-[#25D366]" />],
      ['client', 'לקוח קיים', <UserSearch className="h-[18px] w-[18px] text-[hsl(var(--sale))]" />],
      ['sms', 'SMS', <SmsIcon className="h-[18px] w-[18px] text-primary" />],
      ['email', 'אימייל', <GmailIcon className="h-[18px] w-[18px]" />],
      ['link', 'קישור', <Link2 className="h-[18px] w-[18px] text-foreground" />],
    ];
    const choose = (tab: typeof inlineTab) => { setInlineTab(tab); if (tab === 'whatsapp' || tab === 'sms' || tab === 'email') setRecipientMode(tab); };
    const channel = inlineTab === 'whatsapp' || inlineTab === 'sms' || inlineTab === 'email' ? inlineTab : null;
    const logo = channel === 'whatsapp' ? <WhatsAppIcon className="h-6 w-6 text-[#25D366]" /> : channel === 'sms' ? <SmsIcon className="h-6 w-6 text-primary" /> : <GmailIcon className="h-6 w-6" />;
    return <div dir="rtl" className="bg-card">
      <div className="space-y-3 p-3">
        <div role="tablist" aria-label="דרך השיתוף" className="flex flex-wrap gap-1.5">
          {tabs.map(([tab, text, icon]) => <button key={tab} type="button" role="tab" aria-selected={inlineTab === tab} onClick={() => choose(tab)} className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-colors ${inlineTab === tab ? 'border-2 border-success bg-success/10 text-foreground' : 'border-border bg-card text-muted-foreground hover:bg-muted/50'}`}>{icon}{text}</button>)}
        </div>
        {inlineTab === 'link' && results[0] && <ShareLinkPanel result={results[0]} />}
        {inlineTab === 'client' && <ShareExistingClient onPick={c => { setRecipientName(c.name); setRecipientValue(c.phone); choose('whatsapp'); }} />}
        {channel && <>
          {/* Name and number on one row, the channel's logo in front: nothing else needed to say what goes where. */}
          <div className="flex items-center gap-2">
            <span className="inline-flex h-11 w-9 shrink-0 items-center justify-center">{logo}</span>
            <Input aria-label="שם" placeholder="שם" className="h-11 min-w-0 flex-1 text-base" value={recipientName} onChange={(event) => setRecipientName(event.target.value)} />
            <Input aria-label={channel === 'email' ? 'אימייל' : 'טלפון'} placeholder={channel === 'email' ? 'אימייל' : 'טלפון'} type={channel === 'email' ? 'email' : 'tel'} inputMode={channel === 'email' ? 'email' : 'tel'} dir="ltr" className="h-11 min-w-0 flex-[1.2] text-right text-base" value={recipientValue} onChange={(event) => setRecipientValue(event.target.value)} />
          </div>
          {channel === 'whatsapp' && composer}
          {busy && <SendingStatusTicker />}
        </>}
      </div>
      {/* SMS and email end with the same green button, pinned at the bottom left (WhatsApp's composer has its own). */}
      {(channel === 'sms' || channel === 'email') && <div className="sticky bottom-0 z-10 flex justify-end border-t border-border bg-card px-3 py-2">
        <Button type="button" variant="success" className="h-11 gap-1.5 px-5 text-base font-bold" disabled={busy || !recipientValue.trim()} onClick={() => void run(channel)}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Send className="h-4 w-4" />שליחה</>}</Button>
      </div>}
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
