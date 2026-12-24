import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { resolveLeadGender } from '@/lib/hebrewGender';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { dialogParts } from '@/components/ui/inline-dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Loader2, X, Send, Clock, CheckCircle2, FileText, Footprints, HandCoins, Handshake, KeyRound, Plus, type LucideIcon } from 'lucide-react';
import { HandSignature } from '@/components/icons/HandSignature';
import { toast } from 'sonner';
import { publicUrl } from '@/lib/publicUrl';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { notifyDemoReadOnly } from '@/lib/demoReadOnly';
import {
  PropertyMeta,
  PropertyThumb,
  propertyFullAddress,
  type PropertyOption,
} from '@/components/leads/LinkedPropertiesField';

export type TemplateKey = 'offer_letter' | 'lease_agreement' | 'tour_agreement' | 'commission_sharing' | 'custom_pdf';

export const DOC_TYPE_LABEL: Record<TemplateKey, string> = {
  tour_agreement: 'הסכם סיור בנכס',
  offer_letter: 'הצעת רכישה',
  lease_agreement: 'חוזה שכירות',
  commission_sharing: 'שיתוף בעמלה עם מתווך אחר',
  custom_pdf: 'מסמך PDF',
};

/** Panel title while a document of each type is being prepared. */
const DOC_NEW_TITLE: Record<TemplateKey, string> = {
  tour_agreement: 'הסכם סיור חדש',
  offer_letter: 'הצעת רכישה חדשה',
  lease_agreement: 'חוזה שכירות חדש',
  commission_sharing: 'הסכם שיתוף עמלה חדש',
  custom_pdf: 'מסמך PDF חדש',
};

export const DOC_TILES: ReadonlyArray<{ value: Exclude<TemplateKey, 'custom_pdf'>; label: string; icon: LucideIcon }> = [
  { value: 'tour_agreement', label: 'סיור בנכס', icon: Footprints },
  { value: 'offer_letter', label: 'הצעת רכישה', icon: HandCoins },
  { value: 'lease_agreement', label: 'חוזה שכירות', icon: KeyRound },
  { value: 'commission_sharing', label: 'שיתוף עמלה', icon: Handshake },
];

const MAX_PDF_BYTES = 8 * 1024 * 1024;

function tourDateText(v: string) {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  const day = new Intl.DateTimeFormat('he-IL', { weekday: 'short' }).format(d);
  const date = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric' }).format(d);
  const time = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit' }).format(d);
  return `${day} ${date} בשעה ${time}`;
}

/** A bold keyword inside the sentence that opens a small editor, like the WhatsApp scan range. */
function Kw({ label, empty, children }: { label: ReactNode; empty?: boolean; children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={cn('inline font-bold underline decoration-dotted decoration-2 underline-offset-4 hover:text-primary', empty ? 'text-muted-foreground' : 'text-foreground')}>{label}</button>
      </PopoverTrigger>
      <PopoverContent dir="rtl" align="center" className="w-72 space-y-2 p-3 text-right">{children}</PopoverContent>
    </Popover>
  );
}

/** The document a client card suggests first: brokers share commission, rentals sign a lease, sellers get offers. */
export function defaultSignatureTemplate(kind: string | null | undefined): TemplateKey {
  if (kind === 'broker' || kind === 'affiliate') return 'commission_sharing';
  if (kind === 'landlord' || kind === 'renter') return 'lease_agreement';
  if (kind === 'seller') return 'offer_letter';
  return 'tour_agreement';
}

type Lead = {
  id: string;
  full_name: string | null;
  phone_number: string;
  interest_tag?: string | null;
};

type ClosingDoc = {
  id: string;
  title: string;
  template_key: string;
  status: 'draft' | 'sent' | 'awaiting_signature' | 'viewed' | 'signed' | 'expired' | 'cancelled';
  sign_token: string;
  sent_at: string | null;
  signed_at: string | null;
  reminder_sent_at: string | null;
  created_at: string;
};

type Listing = PropertyOption & { property_title: string };

const STATUS_BADGE: Record<ClosingDoc['status'], { label: string; tone: string; icon: typeof Clock }> = {
  draft: { label: 'טיוטה', tone: 'bg-muted text-muted-foreground', icon: FileText },
  sent: { label: 'ממתין לחתימה', tone: 'bg-warning/15 text-warning-foreground border border-warning/30', icon: Clock },
  awaiting_signature: { label: 'ממתין לחתימה', tone: 'bg-warning/15 text-warning-foreground border border-warning/30', icon: Clock },
  viewed: { label: 'נצפה', tone: 'bg-primary/10 text-primary', icon: Clock },
  signed: { label: 'נחתם', tone: 'bg-success/15 text-success border border-success/30', icon: CheckCircle2 },
  expired: { label: 'פג תוקף', tone: 'bg-destructive/10 text-destructive', icon: Clock },
  cancelled: { label: 'בוטל', tone: 'bg-muted text-muted-foreground', icon: Clock },
};

export function ClosingRoomDialog({
  lead,
  open,
  onOpenChange,
  defaultTemplate = 'offer_letter',
  defaultListingId,
  defaultTourId,
  defaultTourDate,
  defaultTerms,
  inline = false,
  onTitleChange,
}: {
  lead: Lead | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Pre-selects a template — e.g. 'tour_agreement' for the pre-tour signature flow. */
  defaultTemplate?: TemplateKey;
  defaultListingId?: string | null;
  /** Exact tour whose lifecycle advances when this agreement is sent or signed. */
  defaultTourId?: string | null;
  /** datetime-local value (YYYY-MM-DDTHH:mm) pre-filled from a booked tour. */
  defaultTourDate?: string;
  /** Extra terms pre-filled from a booked tour, such as the visited addresses. */
  defaultTerms?: string;
  /** Render inside the page instead of a popup. */
  inline?: boolean;
  /** Reports the title that fits the chosen document, and null once the form goes away. */
  onTitleChange?: (title: string | null) => void;
}) {
  const D = dialogParts(inline, () => onOpenChange(false));
  const demo = usePublicWorkspace();
  const queryClient = useQueryClient();
  const [template, setTemplate] = useState<TemplateKey>(defaultTemplate);
  const [listingId, setListingId] = useState<string>(defaultListingId ?? '');
  const [price, setPrice] = useState<string>('');
  const [terms, setTerms] = useState<string>('');
  const [tourDate, setTourDate] = useState<string>('');
  const [identityNumber, setIdentityNumber] = useState<string>('');
  const [dealType, setDealType] = useState<'sale' | 'rent'>(
    defaultTemplate === 'lease_agreement' ? 'rent' : 'sale',
  );
  // Sale defaults to a percentage of the price; rent defaults to one month's rent.
  const [commissionMode, setCommissionMode] = useState<'percent' | 'fixed' | 'first_month'>('percent');
  const [commissionPercent, setCommissionPercent] = useState<string>('2');
  const [commissionAmount, setCommissionAmount] = useState<string>('');
  const [partnerBrokerName, setPartnerBrokerName] = useState('');
  const [partnerBrokerLicense, setPartnerBrokerLicense] = useState('');
  const [commissionSharePercent, setCommissionSharePercent] = useState('50');
  const [busy, setBusy] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customPdf, setCustomPdf] = useState<string | null>(null);
  const [customPdfInfo, setCustomPdfInfo] = useState<{ name: string; size: number } | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [introText, setIntroText] = useState('');
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const docTitle = template === 'custom_pdf' ? (customTitle.trim() || DOC_NEW_TITLE.custom_pdf) : DOC_NEW_TITLE[template];
  useEffect(() => { onTitleChange?.(docTitle); }, [docTitle]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onTitleChange?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps

  function chooseTemplate(next: TemplateKey) {
    setTemplate(next);
    if (next === 'commission_sharing' && !partnerBrokerName) setPartnerBrokerName(lead?.full_name ?? '');
  }

  // Phones hand over PDFs with odd or empty types, so the file itself is checked (it must start with %PDF).
  async function pickPdf(file: File) {
    if (file.size > MAX_PDF_BYTES) { toast.error('הקובץ גדול מ 8MB'); return; }
    setPdfBusy(true);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      if (String.fromCharCode(...buf.subarray(0, 5)) !== '%PDF-') { toast.error('הקובץ שנבחר אינו PDF'); return; }
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      setCustomPdf(btoa(bin));
      setCustomPdfInfo({ name: file.name, size: file.size });
      setCustomTitle(file.name.replace(/\.pdf$/i, '').slice(0, 120));
      setTemplate('custom_pdf');
      toast.success('הקובץ נטען ומוכן לשליחה');
    } catch {
      toast.error('לא ניתן לקרוא את הקובץ');
    } finally {
      setPdfBusy(false);
    }
  }
  const [prepared, setPrepared] = useState<{ id: string; pdfPath: string | null } | null>(null);
  // The WhatsApp message preview: only the document name is free text in the approved template.
  const [sendTitle, setSendTitle] = useState('');
  const [brokerName, setBrokerName] = useState('');
  useEffect(() => { if (!open) setPrepared(null); }, [open]);

  useEffect(() => {
    if (open) {
      setTemplate(defaultTemplate);
      setListingId(defaultListingId ?? '');
      if (defaultTourDate) setTourDate(defaultTourDate);
      if (defaultTerms) setTerms(defaultTerms);
      setIdentityNumber(String((lead as any)?.identity_number ?? ''));
    } else {
      setTemplate(defaultTemplate);
      setListingId(defaultListingId ?? '');
      setPrice('');
      setTerms('');
      setTourDate('');
      setIdentityNumber('');
      setCommissionAmount('');
      setCommissionPercent('2');
      setPartnerBrokerName('');
      setPartnerBrokerLicense('');
      setCommissionSharePercent('50');
      setCustomPdf(null);
      setCustomPdfInfo(null);
      setCustomTitle('');
      setIntroText('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Deal type follows the chosen template, and the commission mode follows the
  // deal type (rent = first month's rent, sale = percentage).
  useEffect(() => {
    const next: 'sale' | 'rent' = template === 'lease_agreement' ? 'rent' : template === 'offer_letter' || template === 'commission_sharing' ? 'sale' : dealType;
    if (next !== dealType) setDealType(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template]);

  useEffect(() => {
    setCommissionMode(dealType === 'rent' ? 'first_month' : 'percent');
  }, [dealType]);


  const { data: listings = [] } = useQuery({
    queryKey: ['listings-mini'],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('listings')
        .select('id, property_title, address, city, deal_type, asking_price, rooms, image_url, media_photos, house_number, apartment_number')
        .eq('is_published', true)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data || []) as Listing[];
    },
  });

  const { data: docs = [] } = useQuery({
    queryKey: ['closing-docs', lead?.id],
    enabled: !!lead && open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('closing_documents')
        .select('id, title, template_key, status, sign_token, sent_at, signed_at, reminder_sent_at, created_at')
        .eq('lead_id', lead!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as ClosingDoc[];
    },
  });

  const selectedListing = useMemo(
    () => listings.find((l) => l.id === listingId),
    [listings, listingId],
  );

  useEffect(() => {
    if (selectedListing?.asking_price && !price) {
      setPrice(String(selectedListing.asking_price));
    }
  }, [selectedListing, price]);

  /**
   * Edge-function errors arrive as FunctionsHttpError with the real reason in
   * the response body — read it so the broker sees why sending failed instead
   * of a bare "non-2xx status code".
   */
  async function edgeMessage(err: any, fallback: string): Promise<string> {
    try {
      const res = err?.context;
      if (res && typeof res.json === 'function') {
        const j = await res.clone().json();
        const e = j?.error;
        if (typeof e === 'string') return e;
        if (e?.fieldErrors) return Object.values(e.fieldErrors).flat().join(', ');
        if (j?.details) return String(j.details);
      }
    } catch { /* body already consumed or not JSON */ }
    return err?.message || fallback;
  }

  async function generateAndSend() {
    if (demo) { notifyDemoReadOnly(); return; }
    if (!lead || busy) return;
    if (template === 'custom_pdf' && !customPdf) { toast.error('יש לבחור קובץ PDF'); return; }
    if (template === 'commission_sharing' && !partnerBrokerName.trim()) {
      toast.error('יש להזין את שם המתווך המשתף');
      return;
    }
    setBusy(true);
    try {
      const { data: gen, error: genErr } = await supabase.functions.invoke('generate-closing-doc', {
        body: {
          lead_id: lead.id,
          template_key: template,
          custom_pdf_base64: template === 'custom_pdf' ? customPdf ?? undefined : undefined,
          custom_title: template === 'custom_pdf' ? customTitle.trim() || undefined : undefined,
          intro_text: introText.trim() || undefined,
          listing_id: listingId || undefined,
          tour_id: template === 'tour_agreement' ? defaultTourId || undefined : undefined,
          terms: terms.trim() || undefined,
          price_override: price ? Number(price) : undefined,
          tour_date: template === 'tour_agreement' && tourDate ? tourDate : undefined,
          identity_number: identityNumber.trim() || undefined,
          deal_type: dealType,
          commission_mode: commissionMode,
          commission_percent:
            commissionMode === 'percent' && commissionPercent ? Number(commissionPercent) : undefined,
          commission_amount:
            commissionMode === 'fixed' && commissionAmount ? Number(commissionAmount) : undefined,
          partner_broker_name: template === 'commission_sharing' ? partnerBrokerName.trim() : undefined,
          partner_broker_license: template === 'commission_sharing' && partnerBrokerLicense.trim() ? partnerBrokerLicense.trim() : undefined,
          commission_share_percent: template === 'commission_sharing' ? Number(commissionSharePercent) : undefined,

        },
      });
      if (genErr) throw new Error(await edgeMessage(genErr, 'הפקת המסמך נכשלה'));
      const documentId = (gen as any)?.document_id;
      if (!documentId) throw new Error('לא הוחזר מזהה מסמך');

      setPrepared({ id: documentId, pdfPath: (gen as any)?.pdf_path ?? null });
      const [{ data: row }, { data: auth }] = await Promise.all([
        supabase.from('closing_documents').select('title').eq('id', documentId).maybeSingle(),
        supabase.auth.getUser(),
      ]);
      setSendTitle(String((row as any)?.title ?? docTitle));
      if (auth.user) {
        const { data: prof } = await supabase.from('profiles').select('full_name').eq('id', auth.user.id).maybeSingle();
        setBrokerName(String((prof as any)?.full_name ?? '').trim());
      }
    } catch (e: any) {
      toast.error('הפקת המסמך נכשלה', { description: e?.message });
    } finally {
      setBusy(false);
    }
  }

  async function viewPrepared() {
    if (!prepared?.pdfPath) { toast.error('אין קובץ זמין לצפייה'); return; }
    const { data, error } = await supabase.storage.from('closing-docs').createSignedUrl(prepared.pdfPath, 300);
    if (error || !data?.signedUrl) { toast.error('לא ניתן לפתוח את הקובץ'); return; }
    window.open(data.signedUrl, '_blank', 'noopener');
  }

  async function confirmSend() {
    if (demo) { notifyDemoReadOnly(); return; }
    if (!lead || !prepared || busy) return;
    setBusy(true);
    try {
      const { data: sendRes, error: sendErr } = await supabase.functions.invoke('send-closing-doc', {
        body: {
          document_id: prepared.id,
          title: sendTitle.trim() || undefined,
          site_url: publicUrl('').replace(/\/$/, ''),
        },
      });
      if (sendErr) throw new Error(await edgeMessage(sendErr, 'שליחת המסמך נכשלה'));
      if ((sendRes as any)?.success === false) {
        throw new Error((sendRes as any)?.error || 'שליחת המסמך נכשלה');
      }
      setPrepared(null);
      toast.success('המסמך נשלח לחתימה', {
        description: resolveLeadGender(lead as never) === 'female' ? `${lead.full_name || 'הלקוחה'} תקבל קישור בוואטסאפ לעיון וחתימה.` : `${lead.full_name || 'הלקוח'} יקבל קישור בוואטסאפ לעיון וחתימה.`,
      });
      queryClient.invalidateQueries({ queryKey: ['closing-docs', lead.id] });
      queryClient.invalidateQueries({ queryKey: ['lead-signature-docs', lead.id] });
      queryClient.invalidateQueries({ queryKey: ['signature-status-strip', lead.id] });
      queryClient.invalidateQueries({ queryKey: ['tour-digiform-sent', lead.id] });
      queryClient.invalidateQueries({ queryKey: ['deal-room-leads'] });
    } catch (e: any) {
      toast.error('שליחת המסמך נכשלה', { description: e?.message });
    } finally {
      setBusy(false);
    }
  }

  function copyLink(token: string) {
    const url = publicUrl(`/sign/${token}`);
    navigator.clipboard.writeText(url);
    toast.success('קישור החתימה הועתק');
  }

  const clientName = lead?.full_name || (resolveLeadGender(lead as never) === 'female' ? 'הלקוחה' : 'הלקוח');
  const priceLabel = template === 'offer_letter' ? 'מחיר הצעה' : dealType === 'sale' ? 'מחיר הנכס' : 'שכר דירה';
  const commissionText = commissionMode === 'first_month' ? 'חודש שכירות אחד' : commissionMode === 'percent' ? `${commissionPercent || 0}%` : commissionAmount ? `₪${Number(commissionAmount).toLocaleString('en-US')}` : 'סכום לבחירה';
  const listingKw = (
    <Kw label={selectedListing ? propertyFullAddress(selectedListing) : 'לבחירה'} empty={!selectedListing}>
      <Label className="text-xs">נכס מקושר</Label>
      <div className="max-h-64 space-y-1 overflow-y-auto">
        <button type="button" onClick={() => setListingId('')} className={cn('w-full rounded-md px-2 py-1.5 text-right text-sm hover:bg-muted', !listingId && 'font-bold')}>ללא נכס</button>
        {listings.map((l) => (
          <button key={l.id} type="button" onClick={() => { setListingId(l.id); setPrice(l.asking_price ? String(l.asking_price) : ''); }} className={cn('flex w-full items-center gap-2 rounded-md p-1.5 text-right hover:bg-muted', l.id === listingId && 'bg-muted')}>
            <PropertyThumb p={l} size={36} />
            <span className="min-w-0 truncate text-sm font-semibold">{propertyFullAddress(l)}</span>
          </button>
        ))}
      </div>
    </Kw>
  );
  const priceKw = (
    <Kw label={price ? `₪${Number(price).toLocaleString('en-US')}` : 'לא צוין'} empty={!price}>
      <Label className="text-xs">{priceLabel} (₪)</Label>
      <Input inputMode="numeric" dir="ltr" value={price ? Number(price).toLocaleString('en-US') : ''} onChange={(e) => setPrice(e.target.value.replace(/\D/g, '').slice(0, 12))} />
    </Kw>
  );
  const typeKw = (
    <Kw label={template === 'custom_pdf' ? 'מסמך PDF' : template === 'commission_sharing' ? 'הסכם שיתוף עמלה' : DOC_TYPE_LABEL[template]}>
      <Label className="text-xs">סוג המסמך</Label>
      <div className="space-y-1">
        {DOC_TILES.map(({ value, icon: Icon }) => <button key={value} type="button" onClick={() => chooseTemplate(value)} className={cn('flex w-full items-center gap-2 rounded-md px-2 py-2 text-right text-sm hover:bg-muted', template === value && 'bg-muted font-bold')}><Icon className="h-4 w-4 shrink-0 text-[#f97316]" />{DOC_TYPE_LABEL[value]}</button>)}
        <button type="button" onClick={() => pdfInputRef.current?.click()} className={cn('flex w-full items-center gap-2 rounded-md px-2 py-2 text-right text-sm hover:bg-muted', template === 'custom_pdf' && 'bg-muted font-bold')}><Plus className="h-4 w-4 shrink-0 text-[#f97316]" />העלאת מסמך PDF</button>
      </div>
    </Kw>
  );
  const introKw = <>טקסט מקדים ללקוח: <Kw label={introText.trim() ? (introText.trim().length > 40 ? `${introText.trim().slice(0, 40)}…` : introText.trim()) : 'ללא'} empty={!introText.trim()}>
    <Label className="text-xs">טקסט מקדים (יוצג ללקוח מעל המסמך)</Label>
    <Textarea rows={4} value={introText} onChange={(e) => setIntroText(e.target.value)} maxLength={1500} />
  </Kw>.</>;
  const termsKw = <>סעיפים נוספים: <Kw label={terms.trim() ? (terms.trim().length > 40 ? `${terms.trim().slice(0, 40)}…` : terms.trim()) : 'ללא'} empty={!terms.trim()}>
    <Label className="text-xs">סעיפים מותאמים</Label>
    <Textarea rows={4} placeholder="השאירו ריק כדי להשתמש בסעיף הסטנדרטי של התבנית." value={terms} onChange={(e) => setTerms(e.target.value)} maxLength={4000} />
  </Kw>.</>;

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Content className={cn("flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden", !inline && "max-w-lg")} dir="rtl">
        {!inline && <D.Header>
          <D.Title className="flex items-center gap-2">
            <HandSignature data-panel-icon className="h-5 w-5 text-orange-500" />
            {docTitle}
          </D.Title>
        </D.Header>}

        {prepared ? (
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain">
            <p className="text-base font-bold">סיכום לפני שליחה</p>
            <dl className="space-y-1.5 rounded-lg border border-border p-3 text-sm">
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">מסמך</dt><dd className="font-medium">{docTitle}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{template === 'commission_sharing' ? 'מתווך משתף' : 'לקוח'}</dt><dd className="font-medium">{template === 'commission_sharing' ? partnerBrokerName : lead?.full_name || 'ללא שם'}</dd></div>
              {template !== 'custom_pdf' && selectedListing && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">נכס</dt><dd className="truncate font-medium">{propertyFullAddress(selectedListing)}</dd></div>}
              {template !== 'custom_pdf' && price && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{priceLabel}</dt><dd className="font-medium" dir="ltr">₪{Number(price).toLocaleString('en-US')}</dd></div>}
            </dl>
            <Button type="button" variant="outline" className="w-full gap-2" onClick={() => void viewPrepared()}><FileText className="h-4 w-4" />צפייה בקובץ</Button>
            <div className="space-y-2">
              <p className="text-sm font-bold">ההודעה שתישלח בוואטסאפ</p>
              <div className="rounded-xl bg-[#efeae2] p-3">
                <p className="chat-tail-right ms-2 whitespace-pre-wrap break-words rounded-lg bg-white px-3 py-2 text-sm leading-6 text-[#111b21] shadow-sm">
                  היי, זאת ריטה מטעם {brokerName || 'המשרד'}. שלום {lead?.full_name || 'הלקוח'}, המסמך "{sendTitle || docTitle}" מוכן לחתימה דיגיטלית מאובטחת. לצפייה וחתימה: <span className="text-[#027eb5]">קישור אישי לחתימה</span>
                </p>
              </div>
              <Label className="text-xs">שם המסמך בהודעה</Label>
              <Input value={sendTitle} maxLength={200} onChange={(e) => setSendTitle(e.target.value)} />
              <p className="text-xs text-muted-foreground">ההודעה נשלחת בתבנית הוואטסאפ של ריטה ומאושרת, ולכן אפשר לערוך בה את שם המסמך. טקסט חופשי נוסף מוצג ללקוח בעמוד החתימה.</p>
            </div>
          </div>
        ) : (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-0.5">
          {/* Document type: edge to edge tiles like the task types, plus one to upload any PDF. */}
          <div role="radiogroup" aria-label="סוג המסמך" className="grid grid-cols-5 gap-1.5">
            {DOC_TILES.map(({ value, label, icon: Icon }) => {
              const chosen = template === value;
              return <button key={value} type="button" role="radio" aria-checked={chosen} title={DOC_TYPE_LABEL[value]} onClick={() => chooseTemplate(value)} className={cn('flex min-h-[64px] min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-0.5 py-1.5 text-[11px] font-semibold leading-tight transition-colors sm:text-xs', chosen ? 'border-[#f97316] bg-[#f97316] text-white' : 'border-input bg-background text-foreground hover:bg-muted')}>
                <Icon className="h-5 w-5 shrink-0" strokeWidth={1.8} />
                <span className="line-clamp-2 w-full text-center">{label}</span>
              </button>;
            })}
            <button type="button" role="radio" aria-checked={template === 'custom_pdf'} title="הוספת מסמך PDF" onClick={() => pdfInputRef.current?.click()} className={cn('flex min-h-[64px] min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-0.5 py-1.5 text-[11px] font-semibold leading-tight transition-colors sm:text-xs', template === 'custom_pdf' ? 'border-[#f97316] bg-[#f97316] text-white' : 'border-dashed border-input bg-background text-foreground hover:bg-muted')}>
              {pdfBusy ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" /> : <Plus className="h-5 w-5 shrink-0" strokeWidth={2} />}
              <span className="line-clamp-2 w-full text-center">מסמך PDF</span>
            </button>
            <input ref={pdfInputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void pickPdf(f); }} />
          </div>

          {/* One short sentence; every bold word opens a small editor. */}
          <p className="text-base leading-[2.1] text-foreground">
            {template === 'custom_pdf' ? <>
              שליחת {typeKw} <Kw label={customTitle || 'ללא שם'}><Label className="text-xs">שם המסמך</Label><Input value={customTitle} maxLength={120} onChange={(e) => setCustomTitle(e.target.value)} /></Kw> ל<b>{clientName}</b> לחתימה דיגיטלית. {introKw}
            </> : template === 'commission_sharing' ? <>
              שליחת {typeKw} למתווך <Kw label={partnerBrokerName.trim() || 'שם המתווך'} empty={!partnerBrokerName.trim()}><Label className="text-xs">שם המתווך המשתף</Label><Input value={partnerBrokerName} onChange={(e) => setPartnerBrokerName(e.target.value)} maxLength={160} /></Kw>
              {' '}(רישיון <Kw label={partnerBrokerLicense || 'לא צוין'} empty={!partnerBrokerLicense}><Label className="text-xs">מספר רישיון</Label><Input inputMode="numeric" value={partnerBrokerLicense} onChange={(e) => setPartnerBrokerLicense(e.target.value.replace(/\D/g, '').slice(0, 9))} /></Kw>)
              {' '}על הנכס {listingKw} במחיר {priceKw}, כשחלקו בעמלה <Kw label={`${commissionSharePercent || 0}%`}><Label className="text-xs">חלק המתווך המשתף (%)</Label><Input type="number" inputMode="decimal" min="0.1" max="100" step="0.1" value={commissionSharePercent} onChange={(e) => setCommissionSharePercent(e.target.value)} /></Kw>. {termsKw} {introKw}
            </> : <>
              שליחת {typeKw} ל<b>{clientName}</b>
              {template === 'tour_agreement' && <>, לסיור ב<Kw label={tourDate ? tourDateText(tourDate) : 'מועד לבחירה'} empty={!tourDate}><Label className="text-xs">מועד הסיור</Label><Input type="datetime-local" value={tourDate} onChange={(e) => setTourDate(e.target.value)} /></Kw></>}
              {' '}{template === 'offer_letter' ? 'על' : 'בנכס'} {listingKw}, עבור <Kw label={dealType === 'rent' ? 'שכירות' : 'מכירה'}>
                {(['sale', 'rent'] as const).map((v) => <Button key={v} type="button" variant={dealType === v ? 'default' : 'outline'} className="w-full" onClick={() => setDealType(v)}>{v === 'rent' ? 'שכירות' : 'מכירה'}</Button>)}
              </Kw>
              {' '}{template === 'offer_letter' ? 'בהצעה של' : dealType === 'rent' ? 'בשכר דירה של' : 'במחיר'} {priceKw}, בדמי תיווך של <Kw label={commissionText}>
                <div className="grid grid-cols-3 gap-1">
                  {(dealType === 'rent' ? (['first_month', 'percent', 'fixed'] as const) : (['percent', 'fixed'] as const)).map((m) => <Button key={m} type="button" size="sm" variant={commissionMode === m ? 'default' : 'outline'} onClick={() => setCommissionMode(m)}>{m === 'first_month' ? 'חודש' : m === 'percent' ? 'אחוז' : 'סכום'}</Button>)}
                </div>
                {commissionMode === 'percent' && <><Label className="text-xs">אחוז (%)</Label><Input type="number" inputMode="decimal" step="0.1" value={commissionPercent} onChange={(e) => setCommissionPercent(e.target.value)} /></>}
                {commissionMode === 'fixed' && <><Label className="text-xs">סכום (₪)</Label><Input type="number" inputMode="decimal" value={commissionAmount} onChange={(e) => setCommissionAmount(e.target.value)} /></>}
              </Kw>.
              {' '}תעודת זהות: <Kw label={identityNumber || 'לא חובה, הלקוח ימלא בחתימה'} empty={!identityNumber}><Label className="text-xs">תעודת זהות של הלקוח (לא חובה)</Label><Input inputMode="numeric" value={identityNumber} onChange={(e) => setIdentityNumber(e.target.value.replace(/\D/g, '').slice(0, 9))} /></Kw>. {termsKw} {introKw}
            </>}
          </p>

          {template === 'custom_pdf' && customPdfInfo && (
            <div className="flex items-center gap-2 rounded-lg border border-[#f97316]/40 bg-[#fff7ed] p-2">
              <FileText className="h-6 w-6 shrink-0 text-[#f97316]" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{customPdfInfo.name}</p>
                <p className="text-xs text-muted-foreground">{(customPdfInfo.size / 1024 / 1024).toFixed(1)}MB · נטען ומוכן</p>
              </div>
              <button type="button" aria-label="הסרת הקובץ" onClick={() => { setCustomPdf(null); setCustomPdfInfo(null); setTemplate(defaultTemplate === 'custom_pdf' ? 'tour_agreement' : defaultTemplate); }} className="rounded-md p-1 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
            </div>
          )}

          {template !== 'custom_pdf' && selectedListing && (
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2">
              <PropertyThumb p={selectedListing} size={52} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900">{propertyFullAddress(selectedListing)}</p>
                {selectedListing.property_title && <p className="truncate text-[13px] text-slate-500">{selectedListing.property_title}</p>}
                <PropertyMeta p={selectedListing} />
              </div>
            </div>
          )}

          {docs.length > 0 && (
            <div className="border rounded-lg">
              <div className="px-3 py-2 text-xs font-medium border-b bg-muted/40">
                היסטוריית מסמכים
              </div>
              <div className="divide-y max-h-44 overflow-y-auto">
                {docs.map((d) => {
                  const meta = STATUS_BADGE[d.status];
                  const Icon = meta.icon;
                  return (
                    <div key={d.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                      <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{d.title}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {d.signed_at
                            ? `נחתם ב-${new Date(d.signed_at).toLocaleString('he-IL')}`
                            : d.sent_at
                              ? `נשלח ב-${new Date(d.sent_at).toLocaleString('he-IL')}${d.reminder_sent_at ? ' · נשלחה תזכורת' : ''}`
                              : `נוצר ב-${new Date(d.created_at).toLocaleString('he-IL')}`}
                        </p>
                      </div>
                      <Badge className={`${meta.tone} text-[10px] px-2 py-0`} variant="outline">
                        {meta.label}
                      </Badge>
                      {d.status !== 'signed' && d.status !== 'expired' && (
                        <Button size="sm" variant="ghost" onClick={() => copyLink(d.sign_token)}>
                          העתק קישור
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        )}

        <D.Footer className={cn('shrink-0 flex-row justify-between gap-2 border-t border-border pt-3', inline && 'sticky bottom-0 z-10 -mx-4 -mb-4 rounded-b-xl bg-card px-4 pb-4')}>
          <Button variant="outline" onClick={() => (prepared ? setPrepared(null) : onOpenChange(false))} disabled={busy}>
            {prepared ? 'חזרה' : 'ביטול'}
          </Button>
          {prepared ? (
            <Button variant="success" onClick={() => void confirmSend()} disabled={busy || !lead}>
              <Send className="h-4 w-4 ml-1.5" />
              {busy ? 'שולח…' : 'אישור ושליחה'}
            </Button>
          ) : (
            <Button variant="success" onClick={generateAndSend} disabled={busy || !lead || (template === 'custom_pdf' && !customPdf) || (template === 'commission_sharing' && !partnerBrokerName.trim()) || (template === 'commission_sharing' && (!Number(commissionSharePercent) || Number(commissionSharePercent) > 100))}>
              <FileText className="h-4 w-4 ml-1.5" />
              {busy ? 'מפיק…' : 'הפקה וסיכום'}
            </Button>
          )}
        </D.Footer>
      </D.Content>
    </D.Root>
  );
}
