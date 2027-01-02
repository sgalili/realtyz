import { ENTITY_ICONS, type EntityIconKey } from '@/lib/entityIcons';
import { PropertyAttributeControls } from '@/components/properties/PropertyAttributeControls';
import { propertyTypeOptions, formattedNumber } from '@/lib/propertyAttributes';
import { parseBuyerBudget } from '@/lib/buyerBudget';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
/**
 * NewLeadDialog
 * -------------
 * Lightweight "Add Lead" form opened from the Lead CRM toolbar.
 *
 * Hard pipeline separation: the deal_type toggle (מכירה / השכרה) drives which
 * downstream fields render. A Sale lead exposes purchase budget + financing,
 * a Rent lead exposes monthly budget + move-in date — and we never persist
 * the "wrong" set of fields, so the AI Co-Pilot can never accidentally cross-
 * market mortgages to a renter or rentals to a buyer.
 *
 * The deal_type lives in the new top-level `leads.deal_type` column AND is
 * mirrored into `preferences.listing_type` for backward compat with older
 * code paths (importer, demo data, persona prompt fallback).
 */
import { useEffect, useState, type ReactNode } from 'react';
import LinkedPropertiesField, { saveLeadPropertyLinks } from '@/components/leads/LinkedPropertiesField';

import { supabase } from '@/integrations/supabase/client';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { formatPhoneAsTyped } from '@/lib/formatPhone';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { InlineLabeledField } from '@/components/forms/InlineLabeledField';
import { UserPlus, User, Phone, Mail, MapPin, Home, Wallet, BedDouble, Ruler, Calendar, Percent, Hash, Radio, StickyNote, Landmark, Users, X } from 'lucide-react';

const PROPERTY_TYPES = propertyTypeOptions.map(t => ({v:t.value,l:t.label}));
const num = (v: string) => { const d = v.replace(/[^\d.]/g, ''); return d === '' ? undefined : Number(d); };
const fmt = (v: string) => { const d = v.replace(/[^\d.]/g, ''); if (!d) return ''; const [i, f] = d.split('.'); return Number(i || 0).toLocaleString('en-US') + (f !== undefined ? '.' + f : ''); };
import { useServiceAreas } from '@/hooks/useServiceAreas';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';
import { useHomelyConnection } from '@/hooks/useHomelyConnection';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { clientTypePresentation, type ClientPageKind } from '@/lib/clientTypePresentation';

type DealType = 'sale' | 'rent';
/** Contact kind — mirrors preferences.lead_kind used across the CRM. */
type LeadKind = 'buyer' | 'seller' | 'renter' | 'landlord' | 'trader' | 'broker' | 'affiliate';

const KIND_OPTIONS: { v: LeadKind; l: string }[] = [
  { v: 'buyer', l: 'קונה' },
  { v: 'seller', l: 'מוכר' },
  { v: 'renter', l: 'שוכר' },
  { v: 'landlord', l: 'משכיר' },
  { v: 'trader', l: 'משקיע' },
  { v: 'broker', l: 'מתווך' },
  { v: 'affiliate', l: 'שותף' },
];

/** Each contact kind pins its own deal_type + Hebrew interest tag. */
const KIND_MAP: Record<LeadKind, { deal: DealType; tag: string }> = {
  buyer: { deal: 'sale', tag: 'דירה למכירה' },
  seller: { deal: 'sale', tag: 'מוכר נכס' },
  renter: { deal: 'rent', tag: 'דירה להשכרה' },
  landlord: { deal: 'rent', tag: 'משכיר נכס' },
  trader: { deal: 'sale', tag: 'משקיע נדל״ן' },
  broker: { deal: 'sale', tag: 'מתווך' },
  affiliate: { deal: 'sale', tag: 'שותף' },
};

const cell = 'p-3 rounded-lg bg-slate-100 border border-slate-200';
const ic = 'h-3.5 w-3.5 text-slate-700';
const inp = 'h-8 text-sm font-semibold text-slate-900 bg-white';
const Field = ({ icon, label, children, wide }: { id?: string; icon: JSX.Element; label: string; children: ReactNode; wide?: boolean }) => (
  <div className={`${cell} ${wide ? 'col-span-2' : ''}`}>
    <InlineLabeledField icon={icon} label={label}>{children}</InlineLabeledField>
  </div>
);

function normalizeIsraeliPhone(raw: string): string | null {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('972')) digits = '0' + digits.slice(3);
  else if (digits.startsWith('5') && digits.length === 9) digits = '0' + digits;
  if (!/^05\d{8}$/.test(digits)) return null;
  return '972' + digits.slice(1);
}

interface Props {
  open: boolean;
  /** Renders inside the page instead of a popup window. */
  inline?: boolean;
  onOpenChange: (v: boolean) => void;
  /** Optional: pre-select the pipeline (used when launched from a Sale/Rent context). */
  defaultDealType?: 'sale' | 'rent';
  /** Isolated category pages lock creation to their own client type. */
  lockedKind?: ClientPageKind;
  /**
   * Fired right after the contact is saved (created OR merged into an existing
   * phone match). Lets a host flow — e.g. the New Tour dialog — pick up the
   * fresh contact and continue filling its own form without a page change.
   */
  onCreated?: (lead: { id: string; full_name: string; phone_number: string; email: string | null }) => void;
}

export default function NewLeadDialog({ open, onOpenChange, defaultDealType = 'sale', lockedKind, onCreated, inline = false }: Props) {
  const brokersOnly = useBrokersOnly();
  const { connected: homelyConnected } = useHomelyConnection();
  const queryClient = useQueryClient();
  const { checkInArea, isConfigured } = useServiceAreas();
  const activeWorkspaceId = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const [leadKind, setLeadKind] = useState<LeadKind | null>(lockedKind ?? null);
  const [dealType, setDealType] = useState<DealType>(lockedKind ? KIND_MAP[lockedKind].deal : defaultDealType);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp,setWhatsapp] = useState('');
  const [attributes,setAttributes] = useState<Record<string,unknown>>({});
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  /** Hebrew is gendered: this drives how every message addresses the contact. */
  const [gender, setGender] = useState<'male' | 'female' | 'auto'>('auto');

  // Sale-only fields
  const [budgetMax, setBudgetMax] = useState('');
  const [financing, setFinancing] = useState<'cash' | 'mortgage' | 'unknown'>('unknown');

  // Rent-only fields
  const [monthlyMax, setMonthlyMax] = useState('');
  const [moveInDate, setMoveInDate] = useState('');

  // Shared
  const [rooms, setRooms] = useState('');
  const [sqm, setSqm] = useState('');
  const [address, setAddress] = useState('');
  const [propertyType, setPropertyType] = useState('');
  const [targetYield, setTargetYield] = useState('');
  const [unitsCount, setUnitsCount] = useState('');
  const [notes, setNotes] = useState('');
  const [source, setSource] = useState('manual');
  const [saving, setSaving] = useState(false);
  const [linkedListings, setLinkedListings] = useState<string[]>([]);
  /** When user attempts to save an out-of-area lead, we hold the action and ask to confirm. */
  const [pendingOutOfArea, setPendingOutOfArea] = useState(false);
  const typeCopy = clientTypePresentation(lockedKind);

  useEffect(() => {
    if (!open || !lockedKind) return;
    setLeadKind(lockedKind);
    setDealType(KIND_MAP[lockedKind].deal);
  }, [open, lockedKind]);

  /** Rental side of the business (renter looking, or landlord offering). */
  const isRental = dealType === 'rent';
  /** Owners list property data instead of search preferences. */
  const isOwner = leadKind === 'seller' || leadKind === 'landlord';

  /** Picking a contact kind pins the matching pipeline automatically. */
  function pickKind(kind: LeadKind) {
    setLeadKind(kind);
    setDealType(KIND_MAP[kind].deal);
  }

  function reset() {
    setLeadKind(lockedKind ?? null);
    setDealType(lockedKind ? KIND_MAP[lockedKind].deal : defaultDealType);
    setFullName('');
    setPhone('');
    setWhatsapp('');
    setAttributes({});
    setEmail('');
    setCity('');
    setNeighborhood('');
    setGender('auto');
    setBudgetMax('');
    setFinancing('unknown');
    setMonthlyMax('');
    setMoveInDate('');
    setRooms('');
    setSqm('');
    setAddress('');
    setPropertyType('');
    setTargetYield('');
    setUnitsCount('');
    setNotes('');
    setSource('manual');
    setPendingOutOfArea(false);
    setLinkedListings([]);
  }

  /** Resolve which account the contact belongs to (workspace owner or self). */
  async function resolveOwnerId(): Promise<string | null> {
    const uid = user?.id ?? null;
    if (!activeWorkspaceId || !uid || activeWorkspaceId === uid) return uid;
    try {
      const { data } = await supabase
        .from('workspace_memberships')
        .select('workspace_owner_id')
        .eq('user_id', uid)
        .eq('workspace_owner_id', activeWorkspaceId)
        .maybeSingle();
      return data ? activeWorkspaceId : uid;
    } catch {
      return uid;
    }
  }

  async function handleSave(opts: { force?: boolean } = {}) {
    if (!leadKind) {
      toast.error('יש לבחור סוג ליד');
      return;
    }
    if (!fullName.trim()) {
      toast.error('שם מלא הוא שדה חובה');
      return;
    }
    const normalizedPhone = normalizeIsraeliPhone(phone);
    if (!normalizedPhone) {
      toast.error('מספר טלפון לא תקין', {
        description: 'נדרש מספר ישראלי בפורמט 05X-XXXXXXX',
      });
      return;
    }

    if (whatsapp && !normalizeIsraeliPhone(whatsapp)) { toast.error('מספר וואטסאפ לא תקין'); return; }
    const budget = leadKind === 'buyer' || leadKind === 'renter'
      ? parseBuyerBudget(leadKind === 'renter' ? monthlyMax : budgetMax)
      : undefined;
    if (budget === null) {
      toast.error('יש להזין מחיר או טווח מחירים תקין', { description: 'לדוגמה: 7,000 או 7,000-8,000' });
      return;
    }

    // Hyper-local guard: if agent has configured service_areas, warn before
    // saving a lead outside their patch. Soft prompt only, never blocks.
    if (
      !opts.force &&
      isConfigured &&
      city.trim() &&
      !checkInArea(city.trim(), neighborhood.trim() || null)
    ) {
      setPendingOutOfArea(true);
      return;
    }

    // Build pipeline-specific preferences. We deliberately omit the OTHER
    // pipeline's fields so the AI never sees, e.g., a mortgage flag on a
    // rental lead.
    const resolvedGender = gender === 'auto' ? null : gender;

    const preferences: Record<string, unknown> = {
      ...attributes,
      ...(whatsapp && normalizeIsraeliPhone(whatsapp) !== normalizedPhone ? {whatsapp_number:normalizeIsraeliPhone(whatsapp)} : {}),
      lead_kind: leadKind,
      listing_type: isRental ? 'rent' : 'sale', // legacy mirror for older code paths
      deal_side: isOwner ? 'owner' : 'seeker',
      source,
      lead_source: source,
      notes: notes.trim() || undefined,
    };
    // Same preference keys the client card reads, per lead type.
    if (leadKind !== 'broker' && leadKind !== 'affiliate') {
      preferences.property_type = propertyType || undefined;
      if (leadKind === 'trader') {
        preferences.investment_budget = num(budgetMax);
        preferences.target_yield = num(targetYield);
        preferences.units_count = num(unitsCount);
      } else {
        preferences.rooms = num(rooms);
        preferences.sqm = num(sqm);
      }
      if (leadKind === 'buyer') { Object.assign(preferences, budget); preferences.financing = financing; }
      if (leadKind === 'seller') preferences.asking_price = num(budgetMax);
      if (leadKind === 'renter') { Object.assign(preferences, budget); preferences.monthly_rent_max = budget?.budget_max ?? null; }
      if (leadKind === 'landlord') preferences.monthly_rent = num(monthlyMax);
      if (isRental) preferences.move_in_date = moveInDate || undefined;
    }
    // Strip undefined keys for a clean jsonb payload
    Object.keys(preferences).forEach(
      (k) => preferences[k] === undefined && delete preferences[k],
    );

    setSaving(true);
    try {
      const ownerId = await resolveOwnerId();
      if (!ownerId) throw new Error('יש להתחבר');
      const payload = {
        full_name: fullName.trim(),
        phone_number: normalizedPhone,
        email: email.trim() || null,
        city: city.trim() || null,
        neighborhood: neighborhood.trim() || null,
        ...(address.trim() ? { address: address.trim() } : {}),
        deal_type: dealType,
        gender: resolvedGender,
        preferences,
        lead_stage: 'new',
        status: 'new',
        assigned_to: ownerId,
        workspace_owner_id: ownerId,
        interest_tag: KIND_MAP[leadKind].tag,
      } as any;

      let created: any = null;
      let merged = false;

      const ins = await supabase.from('leads').insert(payload).select('id').maybeSingle();
      if (ins.error) {
        const dup =
          ins.error.code === '23505' ||
          /duplicate key value|leads_phone_number|leads_owner_phone|leads_owner_email|leads_email/i.test(
            ins.error.message || '',
          );
        if (!dup) throw ins.error;

        // A contact with this phone already exists — merge into it instead of failing.
        const existing = await supabase
          .from('leads')
          .select('id,gender,preferences')
          .eq('workspace_owner_id', ownerId)
          .eq('phone_number', normalizedPhone)
          .limit(1)
          .maybeSingle();
        if (existing.error || !existing.data?.id) {
          // No such contact in this workspace — try the insert once more before failing.
          const retry = await supabase.from('leads').insert(payload).select('id').maybeSingle();
          if (retry.error) {
            toast.error(`לא ניתן לשמור את ה${typeCopy.singular}`, {
              description: retry.error.message || 'נסו שוב בעוד רגע.',
            });
            return;
          }
          created = retry.data;
        } else {
          const upd = await supabase
          .from('leads')
          .update({
            full_name: payload.full_name,
            ...(address.trim() ? {address:address.trim()} : {}),
            email: payload.email,
            city: payload.city,
            neighborhood: payload.neighborhood,
            deal_type: payload.deal_type,
             gender: payload.gender ?? existing.data.gender,
            preferences: { ...(existing.data.preferences as Record<string,unknown> ?? {}), ...payload.preferences },
            interest_tag: payload.interest_tag,
          } as any)
          .eq('id', existing.data.id)
          .select('id')
          .maybeSingle();
          if (upd.error) throw upd.error;
          created = upd.data;
          merged = true;
        }
      } else {
        created = ins.data;
      }

      // Property relation — persist the linked properties for this contact.
      if (created?.id && linkedListings.length) {
        try {
          await saveLeadPropertyLinks(created.id, linkedListings);
          queryClient.invalidateQueries({ queryKey: ['lead-listings', created.id] });
        } catch {
          toast.error('קישור הנכסים לא נשמר במלואו');
        }
      }


      // Background WhatsApp profile-picture hydration — never blocks the save.
      if (created?.id) {
        supabase.functions
          .invoke('fetch-wa-avatars', { body: { lead_ids: [created.id] } })
          .then(() => Promise.all([
            queryClient.invalidateQueries({ queryKey: ['leads'] }),
            queryClient.invalidateQueries({ queryKey: ['inbox-leads'] }),
          ]))
          .catch(() => {});
      }

      toast.success(merged ? `${typeCopy.singular} עודכן` : `${typeCopy.singular} נוצר בהצלחה`, {
        description: merged
          ? `${fullName.trim()} · הפרטים עודכנו`
          : `${fullName.trim()} · ${KIND_OPTIONS.find((k) => k.v === leadKind)?.l}`,
      });
      if (created?.id) {
        onCreated?.({
          id: String(created.id),
          full_name: fullName.trim(),
          phone_number: normalizedPhone,
          email: email.trim() || null,
        });
      }
      reset();
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['buyer-search'] });
      queryClient.invalidateQueries({ queryKey: ['leads-infinite'] });
      queryClient.invalidateQueries({ queryKey: ['deal-room-leads'] });
    } catch (err: any) {
      toast.error(`יצירת ${typeCopy.singular} נכשלה`, { description: err?.message });
    } finally {
      setSaving(false);
    }

  }

  const kindLabel = KIND_OPTIONS.find((k) => k.v === leadKind)?.l;
  const isProperty = !!leadKind && leadKind !== 'broker' && leadKind !== 'affiliate';
  const numberInput = (id: string, value: string, set: (v: string) => void, placeholder?: string) => (
    <Input id={id} type="text" inputMode="decimal" dir="ltr" className={`${inp} text-right`} value={fmt(value)} placeholder={placeholder} onChange={(e) => set(e.target.value.replace(/[^\d.]/g, ''))} />
  );
  const budgetInput = (id: string, value: string, set: (v: string) => void) => (
    <Input id={id} type="text" inputMode="text" dir="ltr" className={`${inp} text-right`} value={formattedNumber(value)} placeholder="7,000-8,000" onChange={(e) => set(e.target.value)} />
  );

  const close = () => { reset(); onOpenChange(false); };
  const titleNode = <>
    <UserPlus className="h-5 w-5 text-primary shrink-0" />
    <span className="truncate">{lockedKind ? typeCopy.dialogTitle : `איש קשר חדש${kindLabel ? ` · ${kindLabel}` : ''}`}</span>
  </>;
  const content = (
      <>
        {inline
          ? null
          : <DialogHeader className="sticky top-0 z-40 -mx-6 px-6 pt-4 pb-3 bg-background border-b border-border">
              <DialogTitle className="flex min-h-11 items-center gap-2 pe-10">{titleNode}</DialogTitle>
            </DialogHeader>}

        <div className="space-y-5 py-4">
          {!lockedKind && <section className="space-y-2" aria-label="סוג איש הקשר">
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="סוג ליד">
              {KIND_OPTIONS.filter(k => !brokersOnly || k.v !== 'affiliate').map((k) => (
                <button
                  key={k.v}
                  type="button"
                  role="radio"
                  aria-checked={leadKind === k.v}
                  onClick={() => pickKind(k.v)}
                  className={`inline-flex h-9 items-center justify-center gap-1 rounded-md border text-sm font-medium transition-colors ${leadKind === k.v ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:bg-muted'}`}
                >
                  {/* The same client type icons as the dashboard. */}
                  {(() => { const entity = ({ seller: 'sellers', buyer: 'buyers', landlord: 'landlords', renter: 'renters' } as Record<string, EntityIconKey>)[k.v]; if (!entity) return null; const E = ENTITY_ICONS[entity]; return <E.icon className={`h-4 w-4 shrink-0 ${leadKind === k.v ? '' : E.color}`} aria-hidden />; })()}
                  {gender === 'female' ? ({seller:'מוכרת',landlord:'משכירה',trader:'משקיעה',renter:'שוכרת',broker:'מתווכת'} as Record<string,string>)[k.v] ?? k.l : k.l}
                </button>
              ))}
            </div>
          </section>}

          <section className="space-y-2" aria-label="פרטי קשר">
            <div className="grid grid-cols-2 gap-3">
              <Field id="nl-name" icon={<User className={ic} />} label="שם מלא *" wide>
                <Input id="nl-name" className={inp} value={fullName} onChange={(e) => setFullName(e.target.value)} autoFocus />
              </Field>
              <Field id="nl-phone" icon={<Phone className={ic} />} label="טלפון *">
                <Input id="nl-phone" dir="ltr" className={`${inp} text-right`} value={formatPhoneAsTyped(phone)} onChange={(e) => setPhone(formatPhoneAsTyped(e.target.value))} inputMode="tel" maxLength={11} />
              </Field>
              <Field id="nl-whatsapp" icon={<Phone className={ic} />} label="מספר וואטסאפ">
                <Input id="nl-whatsapp" type="tel" inputMode="tel" dir="ltr" className={`${inp} text-right`} value={formatPhoneAsTyped(whatsapp || phone)} maxLength={11} onChange={e => setWhatsapp(formatPhoneAsTyped(e.target.value))} />
              </Field>
              <Field icon={<Users className={ic} />} label="מגדר">
                <Select value={gender} onValueChange={(v) => setGender(v as 'male' | 'female' | 'auto')}>
                  <SelectTrigger className={inp} aria-label="מגדר"><SelectValue>{gender === 'male' ? 'גבר' : gender === 'female' ? 'אישה' : <span className="text-muted-foreground">מגדר</span>}</SelectValue></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">לא צוין</SelectItem>
                    <SelectItem value="male">גבר</SelectItem>
                    <SelectItem value="female">אישה</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field id="nl-email" icon={<Mail className={ic} />} label="אימייל">
                <Input id="nl-email" type="email" dir="ltr" className={`${inp} text-right`} value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
            </div>
          </section>

          {isProperty && (
            <section className="space-y-2" aria-label={isOwner ? 'פרטי הנכס' : leadKind === 'trader' ? 'פרטי השקעה' : 'דרישות'}>
              <p className="text-sm font-semibold">{isOwner ? 'פרטי הנכס' : leadKind === 'trader' ? 'פרטי השקעה' : 'דרישות'}</p>
              <div className="grid grid-cols-2 gap-3">
                <Field id="nl-city" icon={<MapPin className={ic} />} label="עיר">
                  <Input id="nl-city" className={inp} value={city} onChange={(e) => { setCity(e.target.value); setPendingOutOfArea(false); }} />
                </Field>
                <Field id="nl-hood" icon={<MapPin className={ic} />} label="שכונה">
                  <Input id="nl-hood" className={inp} value={neighborhood} onChange={(e) => { setNeighborhood(e.target.value); setPendingOutOfArea(false); }} />
                </Field>
                {isOwner && (
                  <Field id="nl-address" icon={<Home className={ic} />} label="כתובת הנכס" wide>
                    <Input id="nl-address" className={inp} value={address} onChange={(e) => setAddress(e.target.value)} />
                  </Field>
                )}
                <Field icon={<Landmark className={ic} />} label="סוג נכס">
                  <Select value={propertyType || undefined} onValueChange={setPropertyType}>
                    <SelectTrigger className={inp} aria-label="סוג נכס"><SelectValue placeholder="סוג נכס" /></SelectTrigger>
                    <SelectContent>{PROPERTY_TYPES.map((t) => <SelectItem key={t.v} value={t.v}>{t.l}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                {leadKind === 'buyer' && <Field id="nl-budget" icon={<Wallet className={ic} />} label="תקציב מבוקש ₪">{budgetInput('nl-budget', budgetMax, setBudgetMax)}</Field>}
                {leadKind === 'seller' && <Field id="nl-budget" icon={<Wallet className={ic} />} label="מחיר מבוקש ₪">{numberInput('nl-budget', budgetMax, setBudgetMax)}</Field>}
                {leadKind === 'renter' && <Field id="nl-monthly" icon={<Wallet className={ic} />} label="שכר דירה מבוקש ₪">{budgetInput('nl-monthly', monthlyMax, setMonthlyMax)}</Field>}
                {leadKind === 'landlord' && <Field id="nl-monthly" icon={<Wallet className={ic} />} label="שכר דירה מבוקש ₪">{numberInput('nl-monthly', monthlyMax, setMonthlyMax)}</Field>}
                {leadKind === 'trader' ? (
                  <>
                    <Field id="nl-budget" icon={<Wallet className={ic} />} label="תקציב השקעה ₪">{numberInput('nl-budget', budgetMax, setBudgetMax)}</Field>
                    <Field id="nl-yield" icon={<Percent className={ic} />} label="תשואה מבוקשת %">{numberInput('nl-yield', targetYield, setTargetYield)}</Field>
                    <Field id="nl-units" icon={<Hash className={ic} />} label="מספר נכסים">{numberInput('nl-units', unitsCount, setUnitsCount)}</Field>
                  </>
                ) : (
                  <>
                    <Field id="nl-rooms" icon={<BedDouble className={ic} />} label="חדרים">{numberInput('nl-rooms', rooms, setRooms)}</Field>
                    <Field id="nl-sqm" icon={<Ruler className={ic} />} label="שטח מ״ר">{numberInput('nl-sqm', sqm, setSqm)}</Field>
                  </>
                )}
                {leadKind === 'buyer' && (
                  <Field icon={<Wallet className={ic} />} label="מימון">
                    <Select value={financing} onValueChange={(v) => setFinancing(v as 'cash' | 'mortgage' | 'unknown')}>
                      <SelectTrigger className={inp} aria-label="מימון"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unknown">לא צוין</SelectItem>
                        <SelectItem value="cash">מזומן</SelectItem>
                        <SelectItem value="mortgage">משכנתא</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
                {isRental && (
                  <Field id="nl-movein" icon={<Calendar className={ic} />} label={isOwner ? 'תאריך פינוי' : 'תאריך כניסה'}>
                    <Input id="nl-movein" type="date" className={inp} value={moveInDate} onChange={(e) => setMoveInDate(e.target.value)} />
                  </Field>
                )}
              </div>
              <PropertyAttributeControls value={attributes} onChange={patch => setAttributes(current => ({...current,...patch}))} />
            </section>
          )}

          {leadKind && (
            <section className="space-y-2" aria-label="מקור והערות">
              <div className="grid grid-cols-2 gap-3">
                <Field icon={<Radio className={ic} />} label="ערוץ הגעה" wide>
                  <Select value={source} onValueChange={setSource}>
                    <SelectTrigger className={inp} aria-label="ערוץ הגעה"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="manual">ידנית</SelectItem>
                      <SelectItem value="whatsapp">וואטסאפ</SelectItem>
                      <SelectItem value="facebook">פייסבוק</SelectItem>
                      <SelectItem value="facebook_groups">פייסבוק קבוצות</SelectItem>
                      <SelectItem value="instagram">אינסטגרם</SelectItem>
                      <SelectItem value="inbound_call">שיחה נכנסת</SelectItem>
                      <SelectItem value="yad2">יד2</SelectItem>
                      <SelectItem value="website">אתר</SelectItem>
                      {homelyConnected && <SelectItem value="homely">הומלי</SelectItem>}
                    </SelectContent>
                  </Select>
                </Field>
                <Field id="nl-notes" icon={<StickyNote className={ic} />} label="הערות" wide>
                  <Textarea id="nl-notes" rows={2} className="text-sm bg-white" value={notes} onChange={(e) => setNotes(e.target.value)} />
                </Field>
                {isProperty && (
                  <div className={`${cell} col-span-2`}>
                    <LinkedPropertiesField value={linkedListings} onChange={setLinkedListings} />
                  </div>
                )}
              </div>
            </section>
          )}

          {pendingOutOfArea && (
            <div role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-100">
              <div className="font-semibold mb-1">מחוץ לאזורי השירות שהוגדרו</div>
              <div className="flex gap-2 mt-2">
                <Button size="sm" variant="outline" onClick={() => setPendingOutOfArea(false)}>חזרה לעריכה</Button>
                <Button size="sm" onClick={() => handleSave({ force: true })} disabled={saving}>הוספה בכל זאת</Button>
              </div>
            </div>
          )}
        </div>

        <div className={`sticky bottom-0 z-30 ${inline ? '-mx-4 px-4' : '-mx-6 px-6'} py-3 bg-background border-t border-border flex flex-row items-center justify-between gap-2`}>
          <Button variant="outline" onClick={close} disabled={saving}>ביטול</Button>
          <Button onClick={() => handleSave()} disabled={saving || pendingOutOfArea || !leadKind}>
            {saving ? 'שמירה…' : kindLabel ? `הוספת ${kindLabel}` : 'הוספת איש קשר'}
          </Button>
        </div>
      </>
  );
  if (inline) return open ? <section dir="rtl" aria-label="איש קשר חדש" className="min-h-0 flex-1 overflow-y-auto bg-card px-4">{content}</section> : null;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto pt-0 pb-0 gap-0" dir="rtl">
        {content}
      </DialogContent>
    </Dialog>
  );
}
