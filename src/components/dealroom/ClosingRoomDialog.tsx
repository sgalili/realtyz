import { useEffect, useMemo, useState } from 'react';
import { resolveLeadGender } from '@/lib/hebrewGender';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { dialogParts } from '@/components/ui/inline-dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { FileSignature, Send, Clock, CheckCircle2, FileText } from 'lucide-react';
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

type TemplateKey = 'offer_letter' | 'lease_agreement' | 'tour_agreement' | 'commission_sharing';

const DOC_TYPE_LABEL: Record<TemplateKey, string> = {
  tour_agreement: 'הסכם סיור בנכס',
  offer_letter: 'הצעת רכישה',
  lease_agreement: 'חוזה שכירות',
  commission_sharing: 'שיתוף בעמלה עם מתווך אחר',
};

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
  const [prepared, setPrepared] = useState<{ id: string; pdfPath: string | null } | null>(null);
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

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Content className="flex max-h-[calc(100dvh-2rem)] max-w-lg flex-col overflow-hidden" dir="rtl">
        <D.Header>
          <D.Title className="flex items-center gap-2">
            <FileSignature data-panel-icon className="h-5 w-5 text-orange-500" />
            {DOC_TYPE_LABEL[template]}
          </D.Title>
          <D.Description>
            {/* Always written in the gender saved on the client's profile. */}
            {resolveLeadGender(lead as never) === 'female' ? <>בוחרים סוג מסמך, ממלאים פרטים ו{lead?.full_name || 'הלקוחה'} חותמת מהנייד בוואטסאפ.</> : <>בוחרים סוג מסמך, ממלאים פרטים ו{lead?.full_name || 'הלקוח'} חותם מהנייד בוואטסאפ.</>}
          </D.Description>
        </D.Header>

        {prepared ? (
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain">
            <p className="text-base font-bold">סיכום לפני שליחה</p>
            <dl className="space-y-1.5 rounded-lg border border-border p-3 text-sm">
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{template === 'commission_sharing' ? 'מתווך משתף' : 'לקוח'}</dt><dd className="font-medium">{template === 'commission_sharing' ? partnerBrokerName : lead?.full_name || 'ללא שם'}</dd></div>
              {price && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{template === 'offer_letter' ? 'מחיר הצעה' : dealType === 'sale' ? 'מחיר הנכס' : 'מחיר ייחוס'}</dt><dd className="font-medium" dir="ltr">₪{Number(price).toLocaleString('en-US')}</dd></div>}
            </dl>
            <Button type="button" variant="outline" className="w-full gap-2" onClick={() => void viewPrepared()}><FileText className="h-4 w-4" />צפייה בקובץ</Button>
          </div>
        ) : (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-0.5">
          <div>
            <Label className="text-xs">סוג המסמך</Label>
            <Select value={template} onValueChange={(v) => { const next = v as TemplateKey; setTemplate(next); if (next === 'commission_sharing' && !partnerBrokerName) setPartnerBrokerName(lead?.full_name ?? ''); }}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="tour_agreement">הסכם סיור בנכס</SelectItem>
                <SelectItem value="offer_letter">הצעת רכישה</SelectItem>
                <SelectItem value="lease_agreement">חוזה שכירות</SelectItem>
                <SelectItem value="commission_sharing">שיתוף בעמלה עם מתווך אחר</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Deal type + commission terms written into the form's fee clause. */}
          {template !== 'commission_sharing' && <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">סוג עסקה</Label>
              <Select value={dealType} onValueChange={(v) => setDealType(v as 'sale' | 'rent')}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sale">מכירה</SelectItem>
                  <SelectItem value="rent">שכירות</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">דמי תיווך</Label>
              <Select
                value={commissionMode}
                onValueChange={(v) => setCommissionMode(v as 'percent' | 'fixed' | 'first_month')}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {dealType === 'rent' && <SelectItem value="first_month">חודש שכירות אחד</SelectItem>}
                  <SelectItem value="percent">אחוז ממחיר העסקה</SelectItem>
                  <SelectItem value="fixed">סכום קבוע</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>}

          {template !== 'commission_sharing' && commissionMode === 'percent' && (
            <div>
              <Label className="text-xs">אחוז דמי תיווך (%)</Label>
              <Input
                type="number"
                inputMode="decimal"
                step="0.1"
                value={commissionPercent}
                onChange={(e) => setCommissionPercent(e.target.value)}
              />
            </div>
          )}

          {template !== 'commission_sharing' && commissionMode === 'fixed' && (
            <div>
              <Label className="text-xs">סכום דמי תיווך (₪)</Label>
              <Input
                type="number"
                inputMode="decimal"
                value={commissionAmount}
                onChange={(e) => setCommissionAmount(e.target.value)}
              />
            </div>
          )}



          {template === 'commission_sharing' && <div className="space-y-3 rounded-lg border border-border p-3">
            <div><Label htmlFor="partner-broker-name">שם המתווך המשתף</Label><Input id="partner-broker-name" value={partnerBrokerName} onChange={event => setPartnerBrokerName(event.target.value)} maxLength={160} /></div>
            <div><Label htmlFor="partner-broker-license">מספר רישיון של המתווך המשתף</Label><Input id="partner-broker-license" inputMode="numeric" value={partnerBrokerLicense} onChange={event => setPartnerBrokerLicense(event.target.value.replace(/\D/g, '').slice(0, 9))} /></div>
            <div><Label htmlFor="commission-share-percent">חלק המתווך המשתף מהעמלה (%)</Label><Input id="commission-share-percent" type="number" inputMode="decimal" min="0.1" max="100" step="0.1" value={commissionSharePercent} onChange={event => setCommissionSharePercent(event.target.value)} /></div>
          </div>}

          <div>
            <Label className="text-xs">נכס מקושר</Label>
            <Select value={listingId || 'none'} onValueChange={(v) => setListingId(v === 'none' ? '' : v)}>
              <SelectTrigger>
                {/* Plain text only — the rich card is rendered once, below. */}
                <span className="truncate text-sm">
                  {selectedListing ? propertyFullAddress(selectedListing) : 'ללא'}
                </span>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— ללא —</SelectItem>
                {listings.map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    <span className="flex items-center gap-2 text-right">
                      <PropertyThumb p={l} size={40} />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-sm">{propertyFullAddress(l)}</span>
                        {l.property_title && (
                          <span className="block truncate text-[13px] text-slate-500">{l.property_title}</span>
                        )}
                        <PropertyMeta p={l} />
                      </span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedListing && (
              <div className="mt-2 flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2">
                <PropertyThumb p={selectedListing} size={52} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {propertyFullAddress(selectedListing)}
                  </p>
                  {selectedListing.property_title && (
                    <p className="text-[13px] text-slate-500 truncate">{selectedListing.property_title}</p>
                  )}
                  <PropertyMeta p={selectedListing} />
                </div>
              </div>
            )}
          </div>


          {template === 'tour_agreement' && (
            <div>
              <Label className="text-xs">מועד הסיור</Label>
              <Input
                type="datetime-local"
                value={tourDate}
                onChange={(e) => setTourDate(e.target.value)}
              />
            </div>
          )}

          {template !== 'commission_sharing' && <div>
            <Label className="text-xs">תעודת זהות של הלקוח</Label>
            <Input
              inputMode="numeric"
              value={identityNumber}
              onChange={(e) => setIdentityNumber(e.target.value.replace(/\D/g, '').slice(0, 9))}
            />
          </div>}


          <div>
            <Label className="text-xs">
              {template === 'offer_letter' ? 'מחיר הצעה (₪)' : dealType === 'sale' ? 'מחיר הנכס (₪)' : 'מחיר ייחוס (₪)'}
            </Label>
            <Input
              inputMode="numeric"
              dir="ltr"
              value={price ? Number(price).toLocaleString('en-US') : ''}
              onChange={(e) => setPrice(e.target.value.replace(/\D/g, '').slice(0, 12))}
            />
          </div>

          <div>
            <Label className="text-xs">סעיפים מותאמים</Label>
            <Textarea
              rows={3}
              placeholder="השאירו ריק כדי להשתמש בסעיף הסטנדרטי של התבנית."
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              maxLength={4000}
            />
          </div>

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

        <D.Footer className="shrink-0 flex-row justify-between gap-2 border-t border-border pt-3">
          <Button variant="outline" onClick={() => (prepared ? setPrepared(null) : onOpenChange(false))} disabled={busy}>
            {prepared ? 'חזרה' : 'ביטול'}
          </Button>
          {prepared ? (
            <Button variant="success" onClick={() => void confirmSend()} disabled={busy || !lead}>
              <Send className="h-4 w-4 ml-1.5" />
              {busy ? 'שולח…' : 'אישור ושליחה'}
            </Button>
          ) : (
            <Button variant="success" onClick={generateAndSend} disabled={busy || !lead || (template === 'commission_sharing' && !partnerBrokerName.trim()) || (template === 'commission_sharing' && (!Number(commissionSharePercent) || Number(commissionSharePercent) > 100))}>
              <FileText className="h-4 w-4 ml-1.5" />
              {busy ? 'מפיק…' : 'הפקה וסיכום'}
            </Button>
          )}
        </D.Footer>
      </D.Content>
    </D.Root>
  );
}
