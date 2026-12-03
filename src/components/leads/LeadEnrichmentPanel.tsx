import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { effectiveWhatsApp } from '@/lib/propertyAttributes';
import { resolveLeadGender } from '@/lib/hebrewGender';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import {
  Sparkles, Facebook, Instagram, Linkedin, Music2,
  Users as GenderIcon, Mars, Venus, Loader2,
  ChevronDown, ChevronUp, Plus, Trash2, Globe,
  AtSign, MapPin, Building2, Phone as PhoneIcon,
} from 'lucide-react';
import { IsraeliCityPicker } from '@/components/IsraeliCityPicker';
import LeadEnrichmentDialog from '@/components/leads/LeadEnrichmentDialog';
import { BrandIcon } from '@/components/BrandIcon';
import { formatPhoneAsTyped, normalizePhoneForStorage } from '@/lib/formatPhone';



interface Props {
  lead: any;
  hideEnrichmentButton?: boolean;
}

type SocialPlatform = 'facebook' | 'instagram' | 'tiktok' | 'linkedin' | 'x' | 'youtube' | 'other';

const PLATFORM_META: Record<SocialPlatform, { label: string; icon: JSX.Element }> = {
  facebook:  { label: 'Facebook',  icon: <Facebook className="h-3.5 w-3.5 text-[#1877F2]" /> },
  instagram: { label: 'Instagram', icon: <Instagram className="h-3.5 w-3.5 text-pink-600" /> },
  tiktok:    { label: 'TikTok',    icon: <Music2 className="h-3.5 w-3.5 text-slate-900" /> },
  linkedin:  { label: 'LinkedIn',  icon: <Linkedin className="h-3.5 w-3.5 text-[#0A66C2]" /> },
  x:         { label: 'X',         icon: <Globe className="h-3.5 w-3.5 text-slate-900" /> },
  youtube:   { label: 'YouTube',   icon: <Globe className="h-3.5 w-3.5 text-red-600" /> },
  other:     { label: 'אחר',       icon: <Globe className="h-3.5 w-3.5 text-slate-700" /> },
};

interface SocialEntry { platform: SocialPlatform; handle: string; }

function knownFacebookLink(lead: any, prefs: Record<string, any>): string | null {
  const raw =
    prefs.facebook_url ||
    lead.facebook_handle ||
    lead.facebook_page_url ||
    lead.facebook_user_id ||
    lead.messenger_id ||
    null;
  if (!raw) return null;
  const val = String(raw).trim();
  if (!val) return null;
  if (/^https?:\/\//i.test(val)) return val;
  return `https://facebook.com/${val.replace(/^@/, '')}`;
}

function buildInitialSocials(lead: any, prefs: Record<string, any>): SocialEntry[] {
  const list: SocialEntry[] = Array.isArray(prefs.socials) ? [...prefs.socials] : [];
  const fb = knownFacebookLink(lead, prefs);
  const hasFb = list.some((s) => String(s?.platform).toLowerCase() === 'facebook' && String(s?.handle || '').trim());
  if (fb && !hasFb) list.push({ platform: 'facebook', handle: fb });
  if (list.length) return list;
  const seeded: SocialEntry[] = [];
  if (lead.instagram_handle)         seeded.push({ platform: 'instagram', handle: lead.instagram_handle });
  if (prefs.tiktok_handle)           seeded.push({ platform: 'tiktok',    handle: prefs.tiktok_handle });
  if (prefs.linkedin_url)            seeded.push({ platform: 'linkedin',  handle: prefs.linkedin_url });
  return seeded;
}

export default function LeadEnrichmentPanel({ lead, hideEnrichmentButton }: Props) {
  const qc = useQueryClient();
  const brokersOnly = useBrokersOnly();
  const female = resolveLeadGender(lead) === 'female';
  const prefs = (lead.preferences ?? {}) as Record<string, any>;

  const [gender, setGender] = useState<string>(lead.gender ?? prefs.gender ?? '');
  const [leadKind, setLeadKind] = useState<string>(String(prefs.lead_kind ?? ''));
  const [email, setEmail] = useState<string>(lead.email ?? '');
  const [phone, setPhone] = useState<string>(formatPhoneAsTyped(lead.phone_number));
  const [whatsapp, setWhatsapp] = useState(formatPhoneAsTyped(effectiveWhatsApp(lead)));
  const [city, setCity] = useState<string>(lead.city ?? '');
  const [address, setAddress] = useState<string>(lead.address ?? '');
  const [savingField, setSavingField] = useState<string | null>(null);

  const [enriching, setEnriching] = useState(false);

  // Collapsible social section — open by default when the contact already
  // has at least one social profile, collapsed when there is nothing to show.
  const [socials, setSocials] = useState<SocialEntry[]>(() => buildInitialSocials(lead, prefs));
  const [socialOpen, setSocialOpen] = useState(
    () => buildInitialSocials(lead, prefs).some((s) => String(s?.handle ?? '').trim().length > 0),
  );

  useEffect(() => {
    setGender(lead.gender ?? prefs.gender ?? '');
    setLeadKind(String(prefs.lead_kind ?? ''));
    setEmail(lead.email ?? '');
    setPhone(formatPhoneAsTyped(lead.phone_number));
    setWhatsapp(formatPhoneAsTyped(effectiveWhatsApp(lead)));
    setCity(lead.city ?? '');
    setAddress(lead.address ?? '');
  }, [lead.id, lead.gender, prefs.gender, prefs.lead_kind, lead.email, lead.phone_number, prefs.whatsapp_number, lead.city, lead.address]);

  // Re-sync socials whenever the parent lead's preferences change (e.g. after
  // the enrichment dialog writes new social profiles to the DB), so the panel
  // reflects the update without waiting for a full page reload.
  useEffect(() => {
    const next = buildInitialSocials(lead, prefs);
    setSocials(next);
    if (next.some((s) => String(s?.handle ?? '').trim().length > 0)) setSocialOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead.id, JSON.stringify(prefs.socials), prefs.facebook_url, prefs.linkedin_url, prefs.tiktok_handle, lead.instagram_handle]);

  // GreenAPI credentials are now sourced from global workspace settings (api_configs).
  // This panel never reads or writes them locally — the enrichment edge function
  // (fetch-wa-avatars) resolves them server-side.


  async function persist(patch: { col?: Record<string, any>; pref?: Record<string, any> }, fieldKey: string) {
    setSavingField(fieldKey);
    try {
      const update: Record<string, any> = { ...(patch.col ?? {}),...(['phone','whatsapp'].includes(fieldKey) ? {profile_picture_url:null} : {}) };
      if (patch.pref) {
        const current = await supabase.from('leads').select('preferences').eq('id',lead.id).eq('workspace_owner_id',lead.workspace_owner_id).single();
        if (current.error) throw current.error;
        update.preferences = { ...(current.data.preferences as Record<string,unknown> ?? {}), ...patch.pref };
      }
      const { error } = await supabase.from('leads').update(update as any).eq('id', lead.id).eq('workspace_owner_id',lead.workspace_owner_id);
      if (error) throw error;
      qc.invalidateQueries({ queryKey: ['leads-infinite'] });
      qc.invalidateQueries({ queryKey: ['lead-single'] });
      qc.invalidateQueries({ queryKey: ['buyer-search'] });
      if (fieldKey === 'whatsapp' || fieldKey === 'phone') void supabase.functions.invoke('fetch-wa-avatars', { body:{lead_ids:[lead.id],owner_id:lead.workspace_owner_id,force:true} }).then(() => qc.invalidateQueries({queryKey:['leads-infinite']}));
      toast.success('עודכן');
    } catch (e: any) {
      toast.error(e?.message ?? 'שגיאה בעדכון');
    } finally {
      setSavingField(null);
    }
  }

  async function runEnrichment() {
    setEnriching(true);
    try {
      const { data, error } = await supabase.functions.invoke('fetch-wa-avatars', {
        body: { lead_ids: [lead.id], force: true },
      });
      if (error) throw error;
      const updated = (data as any)?.updated ?? 0;
      const failed = (data as any)?.failed ?? 0;
      if (updated > 0)      toast.success('תמונת פרופיל סונכרנה מוואטסאפ');
      else if (failed > 0)  toast.warning('לא נמצאה תמונת פרופיל פעילה לליד זה');
      else                  toast.info('סריקה הושלמה — אין נתונים חדשים להעשרה');
      qc.invalidateQueries({ queryKey: ['leads-infinite'] });
    } catch (e: any) {
      toast.error(e?.message ?? 'שגיאה בסריקה');
    } finally {
      setEnriching(false);
    }
  }

  async function persistSocials(next: SocialEntry[]) {
    setSocials(next);
    const clean = next.filter((s) => s.handle.trim().length > 0);
    await persist({ pref: { socials: clean } }, 'socials');
  }

  const activeSocialCount = socials.filter((s) => s.handle.trim()).length;

  return (
    <div className="space-y-3">

      {/* Contact & Location — phone sits in the same row, right before email */}
      <div>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <PhoneIcon className="h-3.5 w-3.5 text-slate-700" /> טלפון
                {savingField === 'phone' && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
              </Label>
              <Input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(formatPhoneAsTyped(e.target.value))}
                onBlur={() => {
                  if (phone && !/^05\d-\d{7}$/.test(phone)) {
                    toast.error('מספר טלפון לא תקין. יש להזין בפורמט 05X-XXXXXXX');
                    setPhone(formatPhoneAsTyped(lead.phone_number));
                    return;
                  }
                  const normalized = phone ? normalizePhoneForStorage(phone) : null;
                  if (normalized !== (lead.phone_number ?? null)) {
                    persist({ col: { phone_number: normalized } }, 'phone');
                  }
                }}
                className="h-8 text-sm"
                dir="ltr"
                maxLength={11}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`wa-${lead.id}`} className="flex items-center gap-1.5 text-xs font-bold text-slate-900"><BrandIcon name="whatsapp" className="h-4 w-4 text-foreground" />מספר וואטסאפ</Label>
              <Input id={`wa-${lead.id}`} type="tel" inputMode="tel" dir="ltr" maxLength={11} value={whatsapp} onChange={e => setWhatsapp(formatPhoneAsTyped(e.target.value))} onBlur={() => {
                if (whatsapp && !/^05\d-\d{7}$/.test(whatsapp)) { toast.error('מספר וואטסאפ לא תקין'); return; }
                const normalized = whatsapp ? normalizePhoneForStorage(whatsapp) : null;
                const override = normalized === lead.phone_number ? null : normalized;
                if (override !== (prefs.whatsapp_number ?? null)) void persist({pref:{whatsapp_number:override}},'whatsapp');
                if (!whatsapp) setWhatsapp(formatPhoneAsTyped(lead.phone_number));
              }} className="h-8 text-sm" />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <AtSign className="h-3.5 w-3.5 text-slate-700" /> דוא״ל
              {savingField === 'email' && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
            </Label>
            <Input
              type="email"
              value={email}
              placeholder=""
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => {
                const v = email.trim();
                if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { toast.error('דוא״ל לא תקין'); return; }
                if ((v || null) !== (lead.email ?? null)) persist({ col: { email: v || null } }, 'email');
              }}
              className="h-8 text-sm"
              dir="ltr"
              maxLength={255}
            />
          </div>
          {/* Address sits before city, matching how brokers dictate a location. */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-slate-700" /> כתובת
                {savingField === 'address' && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
              </Label>
              <Input
                value={address}
                placeholder="—"
                onChange={(e) => setAddress(e.target.value)}
                onBlur={() => {
                  const v = address.trim();
                  if ((v || null) !== (lead.address ?? null)) persist({ col: { address: v || null } }, 'address');
                }}
                className="h-8 text-sm"
                maxLength={200}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-slate-700" /> עיר
                {savingField === 'city' && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
              </Label>
              <IsraeliCityPicker
                value={city}
                placeholder="—"
                onChange={(v) => {
                  setCity(v);
                  if ((v || null) !== (lead.city ?? null)) persist({ col: { city: v || null } }, 'city');
                }}
                className="h-8 text-sm"
              />

            </div>
          </div>
        </div>
      </div>

      {/* Gender */}
      <div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              {female ? <Venus className="h-4 w-4 text-slate-700" /> : <Mars className="h-4 w-4 text-slate-700" />} מגדר
              {savingField === 'gender' && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
            </Label>
            <Select
              value={gender || undefined}
              onValueChange={(v) => { setGender(v); persist({ col: { gender: v } }, 'gender'); }}
            >
              <SelectTrigger className="h-8 text-sm font-semibold text-slate-900"><SelectValue placeholder="בחר מגדר" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="male">גבר</SelectItem>
                <SelectItem value="female">אישה</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <GenderIcon className="h-3.5 w-3.5 text-slate-700" /> סוג ליד
              {savingField === 'lead_kind' && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
            </Label>
            <Select
              value={leadKind || undefined}
              onValueChange={(v) => { setLeadKind(v); persist({ pref: { lead_kind: v } }, 'lead_kind'); }}
            >
              <SelectTrigger className="h-8 text-sm font-semibold text-slate-900"><SelectValue placeholder="בחר סוג" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="buyer">קונה</SelectItem>
                <SelectItem value="seller">{female ? 'מוכרת' : 'מוכר'}</SelectItem>
                <SelectItem value="renter">{female ? 'שוכרת' : 'שוכר'}</SelectItem>
                <SelectItem value="landlord">{female ? 'משכירה' : 'משכיר'}</SelectItem>
                <SelectItem value="trader">{female ? 'סוחרת' : 'סוחר'}</SelectItem>
                <SelectItem value="broker">מתווך/ת</SelectItem>
                {!brokersOnly && <SelectItem value="affiliate">{female ? 'שותפה' : 'שותף'}</SelectItem>}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>




      {/* Social Profiles — collapsed by default */}
      <div className="rounded-lg border border-slate-200 bg-slate-50/60">
        <button
          type="button"
          onClick={() => setSocialOpen((s) => !s)}
          className="w-full flex items-center justify-between gap-2 p-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-bold text-slate-900">רשתות חברתיות</span>
            <Badge variant="outline" className="text-[10px] font-bold border-slate-300 text-slate-700">
              {activeSocialCount} פעילים
            </Badge>
            <div className="flex items-center gap-1">
              {socials.filter((s) => s.handle.trim()).slice(0, 5).map((s, i) => (
                <span key={i}>{PLATFORM_META[s.platform]?.icon ?? PLATFORM_META.other.icon}</span>
              ))}
            </div>
          </div>
          {socialOpen ? <ChevronUp className="h-4 w-4 text-slate-600" /> : <ChevronDown className="h-4 w-4 text-slate-600" />}
        </button>

        {socialOpen && (
          <div className="px-3 pb-3 space-y-2 border-t border-slate-200 pt-3">
            {socials.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-2">לא הוגדרו פרופילים — הוסף ראשון</p>
            )}
            {socials.map((s, idx) => (
              <div key={idx} className="grid grid-cols-[130px_1fr_auto] items-center gap-2">
                <Select
                  value={s.platform}
                  onValueChange={(v) => {
                    const next = [...socials];
                    next[idx] = { ...next[idx], platform: v as SocialPlatform };
                    persistSocials(next);
                  }}
                >
                  <SelectTrigger className="h-8 text-xs font-semibold text-slate-900">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(PLATFORM_META) as SocialPlatform[]).map((p) => (
                      <SelectItem key={p} value={p}>
                        <span className="flex items-center gap-2">{PLATFORM_META[p].icon} {PLATFORM_META[p].label}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  value={s.handle}
                  placeholder="@handle או URL"
                  onChange={(e) => {
                    const next = [...socials];
                    next[idx] = { ...next[idx], handle: e.target.value };
                    setSocials(next);
                  }}
                  onBlur={() => persistSocials(socials)}
                  className="h-8 text-sm"
                  dir="ltr"
                />
                <button
                  type="button"
                  aria-label="מחק"
                  className="text-slate-500 hover:text-destructive"
                  onClick={() => {
                    const next = socials.filter((_, i) => i !== idx);
                    persistSocials(next);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={() => setSocials((prev) => [...prev, { platform: 'facebook', handle: '' }])}
              className="w-full flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-primary border border-dashed border-slate-300 rounded-md py-2 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" /> הוסף פרופיל
            </button>
          </div>
        )}
      </div>

      {!hideEnrichmentButton && (
        <>

          <Button
            type="button"
            onClick={runEnrichment}
            disabled={enriching}
            className="w-full h-11 text-sm font-bold gap-2 bg-gradient-to-l from-primary to-primary/80"
          >
            {enriching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            סריקת מידע והעשרת פרופיל מהרשת
          </Button>
        </>
      )}

    </div>
  );
}


/* Standalone trigger button so the enrichment CTA can be repositioned
   anywhere in the drawer (e.g. directly under the AI master switch). */
export function LeadEnrichmentButton({ lead }: { lead: any }) {
  const qc = useQueryClient();
  const [enriching, setEnriching] = useState(false);
  async function runEnrichment() {
    setEnriching(true);
    try {
      const { data, error } = await supabase.functions.invoke('fetch-wa-avatars', {
        body: { lead_ids: [lead.id], force: true },
      });
      if (error) throw error;
      const updated = (data as any)?.updated ?? 0;
      const failed = (data as any)?.failed ?? 0;
      if (updated > 0)      toast.success('תמונת פרופיל סונכרנה מוואטסאפ');
      else if (failed > 0)  toast.warning('לא נמצאה תמונת פרופיל פעילה לליד זה');
      else                  toast.info('סריקה הושלמה — אין נתונים חדשים להעשרה');
      qc.invalidateQueries({ queryKey: ['leads-infinite'] });
    } catch (e: any) {
      toast.error(e?.message ?? 'שגיאה בסריקה');
    } finally {
      setEnriching(false);
    }
  }
  return (
    <Button
      type="button"
      onClick={runEnrichment}
      disabled={enriching}
      className="w-full h-10 text-sm font-bold gap-2 bg-gradient-to-l from-primary to-primary/80"
    >
      {enriching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
      סריקת מידע והעשרת פרופיל מהרשת
    </Button>
  );
}

/* Compact icon-only variant: lives inside the contact action bar
   (Call / Email / WhatsApp / Homely) so the broker can trigger the
   network enrichment scan without the legacy full-width CTA. */
export function LeadEnrichmentIconButton({ lead }: { lead: any }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="סריקת מידע והעשרת פרופיל"
        title="סריקת מידע והעשרת פרופיל"
        className="inline-flex items-center justify-center h-8 w-8 rounded-md bg-transparent text-indigo-600 hover:bg-indigo-50 transition-colors"
      >
        <Sparkles className="h-4 w-4" strokeWidth={1.8} />
      </button>
      <LeadEnrichmentDialog open={open} onOpenChange={setOpen} lead={lead} />
    </>
  );
}
