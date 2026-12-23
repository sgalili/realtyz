import { parseBuyerBudget } from '@/lib/buyerBudget';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { PropertyAttributeControls } from '@/components/properties/PropertyAttributeControls';
import { propertyTypeOptions as types, formattedNumber } from '@/lib/propertyAttributes';
import { Button } from '@/components/ui/button';
import { RequirementTagsInput } from '@/components/leads/RequirementTagsInput';
import { Loader2, Pencil, Plus, Search, X } from 'lucide-react';
import { splitTagInput } from '@/components/leads/RequirementTagsInput';
import { hasClientCity } from '@/lib/officeServiceCity';
import { useOfficeServiceCity } from '@/hooks/useOfficeServiceCity';
import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { enrichLeadFromHistory } from '@/lib/leadEnrichment.functions';
import { parseUnifiedRequirements, requirementsHaveChanged, requirementsToText } from '@/lib/unifiedRequirements';

const valueLabels: Record<string,string> = {unknown:'לא צוין',cash:'מזומן',mortgage:'משכנתא'};
const internalKeys = new Set(['lead_kind','deal_side','listing_type','source','lead_source','budget_range','property_type','extra_fields','homely_raw','rita_last_call','financing']);
const labels: Record<string,string> = {budget_min:'תקציב מינימלי',budget_max:'תקציב',rooms:'חדרים',rooms_min:'מינימום חדרים',rooms_max:'מקסימום חדרים',sqm:'שטח במ״ר',sqm_min:'מינימום שטח',sqm_max:'מקסימום שטח',parking:'חניה',elevator:'מעלית',balcony:'מרפסת',mamad:'ממ״ד',storage:'מחסן',accessibility:'נגישות',requirements:'דרישות',financing:'מימון',move_in_date:'כניסה',preferred_area:'אזור מבוקש',cities:'ערים',neighborhoods:'שכונות',floor:'קומה',floor_min:'קומה מינימלית',floor_max:'קומה מקסימלית',pets:'בעלי חיים',furnished:'ריהוט',raw_details:'פרטים שנמסרו'};

export function BuyerRequirements({ leadId,workspaceId,preferences,address,fullName,kind = 'buyer',matchingOnly = false,leadCity = null }: {leadId:string;workspaceId:string;preferences:Record<string,unknown>;address?:string | null;fullName:string;kind?:string;matchingOnly?:boolean;leadCity?:string | null}) {
  const queryClient = useQueryClient();
  const [editingRequirements,setEditingRequirements] = useState(false);
  const [requirementsDraft,setRequirementsDraft] = useState('');
  const [savingRequirements,setSavingRequirements] = useState(false);
  const requirementsText = requirementsToText(preferences['requirements']);
  const requirementsChanged = requirementsHaveChanged(requirementsText, requirementsDraft);
  const [reviewing,setReviewing] = useState(false);
  const [adding,setAdding] = useState(false);
  // No city on the card: ask first, prefilled with the office's service city, then search.
  const cityMissing = ['buyer','renter'].includes(kind) && !hasClientCity(preferences,leadCity);
  const { data: serviceCity } = useOfficeServiceCity(workspaceId,cityMissing);
  const [askingCity,setAskingCity] = useState(false);
  const [cityDraft,setCityDraft] = useState('');
  const [savingCity,setSavingCity] = useState(false);
  // The search found the card missing a city or a budget: ask for exactly what is missing, here, instead of an error.
  const [askBudget,setAskBudget] = useState(false);
  const [askCityServer,setAskCityServer] = useState(false);
  const [budgetDraft,setBudgetDraft] = useState('');
  useEffect(() => {
    const onMissing = (event: Event) => {
      const detail = (event as CustomEvent<{ leadId?: string; error?: string }>).detail;
      if (detail?.leadId !== leadId) return;
      const text = String(detail.error ?? '');
      if (/עיר|אזור/.test(text)) { setCityDraft(current => current || serviceCity || ''); setAskCityServer(true); setAskingCity(true); }
      if (/תקציב/.test(text)) { setAskBudget(true); setAskingCity(true); }
    };
    window.addEventListener('client-match:missing',onMissing);
    return () => window.removeEventListener('client-match:missing',onMissing);
  }, [leadId, serviceCity]);
  const confirmCity = async () => {
    const city = cityDraft.trim();
    if ((cityMissing || askCityServer) && !city) { toast.error('כתבו עיר'); return; }
    if (askBudget && !budgetDraft.trim()) { toast.error('כתבו תקציב'); return; }
    setSavingCity(true);
    try {
      if (askBudget && !(await save('budget',budgetDraft))) return;
      const result = city ? await supabase.from('leads').update({ city }).eq('id',leadId).eq('workspace_owner_id',workspaceId) : { error: null };
      if (result.error) throw result.error;
      setAskBudget(false); setAskCityServer(false);
      for (const key of ['leads-infinite','lead-single']) void queryClient.invalidateQueries({ queryKey:[key] });
      setAskingCity(false);
      window.dispatchEvent(new CustomEvent('client-match:run',{ detail:leadId }));
    } catch { toast.error('שמירת העיר נכשלה'); }
    finally { setSavingCity(false); }
  };
  const [addText,setAddText] = useState('');
  const addTags = (items:string[]) => {
    const base = parseUnifiedRequirements(editingRequirements ? requirementsDraft : requirementsText);
    const next = [...base];
    for (const raw of items) { const item = raw.trim(); if (item && !next.includes(item)) next.push(item); }
    if (next.length === base.length) return;
    setRequirementsDraft(next.join('\n'));
    setEditingRequirements(true);
  };
  const [preparing,setPreparing] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const runEnrichment = useServerFn(enrichLeadFromHistory);
  // The card's match button opens this panel for review instead of searching straight away.
  useEffect(() => {
    const onReview = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== leadId) return;
      setReviewing(true);
      setPreparing(true);
      // No scrolling here: the panel opens right under the toolbar, so its title must stay in view.
      if (!matchingOnly) window.setTimeout(() => panelRef.current?.scrollIntoView({ behavior:'smooth',block:'start' }),50);
      void runEnrichment({ data:{ leadId,workspaceId } })
        .then(async result => {
          const fresh = await supabase.from('leads').select('preferences').eq('id',leadId).eq('workspace_owner_id',workspaceId).maybeSingle();
          const prefs = fresh.data?.preferences && typeof fresh.data.preferences === 'object' && !Array.isArray(fresh.data.preferences) ? fresh.data.preferences as Record<string,unknown> : preferences;
          setRequirementsDraft(requirementsToText(prefs['requirements']));
          if (result.filled.length || result.requirementsAdded.length) for (const key of ['leads-infinite','lead-single','buyer-search']) void queryClient.invalidateQueries({ queryKey:[key] });
        })
        .catch(() => setRequirementsDraft(requirementsText))
        .finally(() => { setPreparing(false); setEditingRequirements(true); });
    };
    window.addEventListener('client-requirements:review',onReview);
    return () => window.removeEventListener('client-requirements:review',onReview);
  },[leadId,workspaceId,requirementsText,matchingOnly]);
  const startMatching = async () => {
    if (savingRequirements) return;
    if (editingRequirements && requirementsChanged) {
      setSavingRequirements(true);
      const saved = await save('requirements',parseUnifiedRequirements(requirementsDraft));
      setSavingRequirements(false);
      if (!saved) return;
    }
    setEditingRequirements(false);
    setReviewing(false);
    if (cityMissing) { setCityDraft(serviceCity ?? ''); setAskingCity(true); return; }
    window.dispatchEvent(new CustomEvent('client-match:run',{ detail:leadId }));
  };

  const save = async (key:string,value:unknown): Promise<boolean> => {
    const patch = key === 'budget' ? parseBuyerBudget(value) : key === 'attributes' && value && typeof value === 'object' ? value : { [key]:value };
    if (!patch) { toast.error('תקציב לא תקין'); return false; }
    try {
      const current = await supabase.from('leads').select('preferences').eq('id',leadId).eq('workspace_owner_id',workspaceId).single();
      if (current.error) throw current.error;
      const prefs = current.data.preferences && typeof current.data.preferences === 'object' && !Array.isArray(current.data.preferences) ? current.data.preferences : {};
      const result = await supabase.from('leads').update({ preferences:JSON.parse(JSON.stringify({ ...prefs,...patch })) }).eq('id',leadId).eq('workspace_owner_id',workspaceId);
      if (result.error) throw result.error;
      for (const key of ['leads-infinite','lead-single','buyer-search']) void queryClient.invalidateQueries({ queryKey:[key] });
      return true;
    } catch { toast.error('שמירת הפרט נכשלה'); return false; }
  };
  const saveRequirements = async () => {
    if (savingRequirements || !requirementsChanged) return;
    setSavingRequirements(true);
    const saved = await save('requirements',parseUnifiedRequirements(requirementsDraft));
    setSavingRequirements(false);
    if (saved) setEditingRequirements(false);
  };

  const type = String(preferences['property_type'] ?? '');
  const options = type && !types.some(t => t.value === type) ? [...types,{value:type,label:type}] : types;
  const numericKeys = ['budget_min','budget_max','rooms','rooms_min','rooms_max','sqm','sqm_min','sqm_max'];
  const display = (value:unknown):string => Array.isArray(value) ? value.map(display).join(' · ') : value && typeof value === 'object' ? Object.entries(value).map(([k,v]) => `${labels[k] ?? k}: ${display(v)}`).join(' · ') : value === true ? 'כן' : value === false ? 'לא' : valueLabels[String(value)] ?? formattedNumber(value);
  const owner = kind === 'seller' || kind === 'landlord';
  const sectionTitle = owner ? `פרטי הנכס של ${fullName}` : `הדרישות של ${fullName}`;
  return <section className={matchingOnly ? 'space-y-3' : 'space-y-3 border-t border-border pt-4'} aria-label={sectionTitle}>{!matchingOnly && <h3 className="text-base font-semibold">{sectionTitle}</h3>}
    {address && <p className="text-sm"><span className="font-medium text-muted-foreground">רחוב / אזור: </span>{address}</p>}
    {!matchingOnly && <><div className="grid grid-cols-2 gap-3"><div className="space-y-1"><Label>סוג נכס</Label><Select value={type} onValueChange={value => void save('property_type',value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{options.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent></Select></div>
      {kind === 'buyer' && <div className="space-y-1"><Label>מימון</Label><Select value={String(preferences['financing'] ?? 'unknown')} onValueChange={value => void save('financing',value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(valueLabels).map(([value,label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>}
      {['buyer','renter'].includes(kind) && <div className="space-y-1"><Label htmlFor={`buyer-${leadId}-budget`}>{kind === 'renter' ? 'שכר דירה מקסימלי' : 'תקציב'}</Label><Input id={`buyer-${leadId}-budget`} dir="ltr" inputMode="text" key={`${preferences['budget_min']}:${preferences['budget_max']}:${preferences['budget_range']}`} defaultValue={formattedNumber(preferences['budget_min'] != null && preferences['budget_max'] != null ? `${Number(preferences['budget_min']).toLocaleString('en-US')}-${Number(preferences['budget_max']).toLocaleString('en-US')}` : String(preferences['budget_range'] ?? (preferences['budget_max'] != null ? Number(preferences['budget_max']).toLocaleString('en-US') : '')))} onChange={event => { event.target.value = formattedNumber(event.target.value.replace(/,/g,'')); }} onBlur={event => { const parsed = parseBuyerBudget(event.target.value); if (!parsed) { toast.error('תקציב לא תקין'); return; } if (parsed.budget_min !== (preferences['budget_min'] ?? null) || parsed.budget_max !== (preferences['budget_max'] ?? null) || parsed.budget_range !== (preferences['budget_range'] ?? null)) void save('budget',event.target.value); }} /></div>}
      {numericKeys.filter(key => !key.startsWith('budget') && (['rooms','sqm'].includes(key) || preferences[key] !== undefined)).map(key => <div key={key} className="space-y-1"><Label htmlFor={`buyer-${leadId}-${key}`}>{labels[key]}</Label><Input id={`buyer-${leadId}-${key}`} key={`${leadId}:${key}:${preferences[key]}`} type="text" dir="ltr" inputMode="decimal" defaultValue={formattedNumber(preferences[key])} onChange={e => { e.target.value = formattedNumber(e.target.value.replace(/,/g,'')); }} onBlur={e => { const value = e.target.value === '' ? null : Number(e.target.value.replace(/,/g,'')); if (value !== (preferences[key] ?? null)) void save(key,value); }} /></div>)}
    </div>
    <PropertyAttributeControls value={preferences} onChange={patch => void save('attributes',patch)} /></>}
    {!owner && <>{['buyer','renter'].includes(kind) && !matchingOnly && <div className="flex items-center gap-2 border-t border-border pt-4"><Search className="h-4 w-4 text-[#ff7100]" /><h3 className="flex-1 text-base font-semibold">{`איתור נכסים להתאמה עבור ${fullName}`}</h3></div>}
    <div ref={panelRef} className={`scroll-mt-24 rounded-xl border bg-muted/20 px-4 py-2.5 transition-colors ${reviewing ? 'border-2 border-success' : 'border-border'}`} aria-label="דרישות ומילות מפתח">
      {reviewing && preparing && <p className="mb-2 text-sm font-semibold text-success" role="status">אוספת דרישות מכל ההיסטוריה…</p>}
      {/* The plus sits at the far end of the title row: while there are no keywords the box is a single line. */}
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-base font-semibold">דרישות ומילות מפתח</h4>
        {!adding && <button type="button" aria-label="הוספת דרישה או מילת מפתח" title="הוספת דרישה או מילת מפתח" className="inline-flex h-8 w-8 shrink-0 items-center justify-center text-foreground/70 hover:text-foreground" onClick={() => setAdding(true)}><Plus className="h-5 w-5" strokeWidth={2.2} /></button>}
      </div>
      {/* The saved keywords show as removable tags; the plus opens a free field (comma separates keywords). Save appears only after a change. */}
      {(adding || parseUnifiedRequirements(editingRequirements ? requirementsDraft : requirementsText).length > 0) && <div className="mt-3 flex flex-wrap items-center gap-2">
        {parseUnifiedRequirements(editingRequirements ? requirementsDraft : requirementsText).map(tag => <span key={tag} className="inline-flex max-w-full items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-base font-medium text-foreground">
          <span className="min-w-0 break-words">{tag}</span>
          <button type="button" aria-label={`מחיקת ${tag}`} className="shrink-0 rounded-full p-0.5 text-muted-foreground hover:bg-primary/20 hover:text-foreground" onClick={() => { const base = parseUnifiedRequirements(editingRequirements ? requirementsDraft : requirementsText); setRequirementsDraft(base.filter(item => item !== tag).join('\n')); setEditingRequirements(true); }}><X className="h-4 w-4" /></button>
        </span>)}
        {adding ? <input autoFocus dir="rtl" aria-label="הוספת דרישה או מילת מפתח" value={addText} placeholder="חיפוש חופשי או מילים מופרדות בפסיק" className="min-w-40 flex-1 border-b border-input bg-transparent px-1 py-1 text-base outline-hidden placeholder:text-muted-foreground"
          onChange={event => { const { tags, rest } = splitTagInput(event.target.value); if (tags.length) addTags(tags); setAddText(rest); }}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addTags([addText]); setAddText(''); } else if (event.key === 'Escape') { setAdding(false); setAddText(''); } }}
          onBlur={() => { addTags([addText]); setAddText(''); setAdding(false); }} />
          : null}
      </div>}
      {editingRequirements && requirementsChanged && <div className="mt-3 flex justify-end">
        <Button type="button" variant="success" data-primary-action="false" disabled={savingRequirements} onClick={() => void saveRequirements()}>{savingRequirements && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />}שמירת דרישות</Button>
      </div>}
    </div>
    {askingCity && <div className="space-y-2 rounded-xl border-2 border-[#ff7100] p-3" role="group" aria-label="עיר לחיפוש">
      <p className="text-base font-semibold">{askBudget && !(cityMissing || askCityServer) ? 'מה התקציב?' : askBudget ? 'עיר ותקציב לחיפוש' : 'באיזו עיר לחפש?'}</p>
      <p className="text-sm text-muted-foreground">{askBudget && !(cityMissing || askCityServer) ? 'כתבו תקציב, הוא יישמר בכרטיס והחיפוש ימשיך.' : serviceCity ? `הצענו את ${serviceCity}, אזור השירות של המשרד. אפשר לשנות. הנתונים יישמרו בכרטיס.` : 'הנתונים יישמרו בכרטיס והחיפוש ימשיך.'}</p>
      {askBudget && <Input dir="ltr" inputMode="text" aria-label={kind === 'renter' ? 'שכר דירה מקסימלי' : 'תקציב'} placeholder={kind === 'renter' ? 'לדוגמה 6,000' : 'לדוגמה 2,000,000-2,500,000'} value={budgetDraft} onChange={event => setBudgetDraft(event.target.value)} className="text-base" />}
      <div className="flex gap-2">
        {(cityMissing || askCityServer) && <Input autoFocus dir="rtl" aria-label="עיר" value={cityDraft} onChange={event => setCityDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void confirmCity(); } }} className="text-base" />}
        <Button type="button" variant="success" className="shrink-0" disabled={savingCity} onClick={() => void confirmCity()}>{savingCity && <Loader2 className="h-4 w-4 animate-spin" />}המשך חיפוש</Button>
      </div>
    </div>}
    {(reviewing || ['buyer','renter'].includes(kind)) && <Button type="button" className="mb-1.5 h-12 w-full text-lg bg-[#ff7100] text-white hover:bg-[#ff7100]/90 disabled:opacity-40" disabled={preparing || savingRequirements || (!reviewing && parseUnifiedRequirements(editingRequirements ? requirementsDraft : requirementsText).length === 0)} onClick={() => void startMatching()}>{savingRequirements || preparing ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Search className="h-4 w-4" />}התחל חיפוש התאמות</Button>}</>}
    {!matchingOnly && <dl className="space-y-1 text-sm">{Object.entries(preferences).filter(([key,value]) => (labels[key] || key === 'notes') && !internalKeys.has(key) && !numericKeys.includes(key) && (owner || key !== 'requirements') && value !== null && value !== '').map(([key,value]) => <div key={key} className="flex gap-3 items-start"><dt className="text-muted-foreground shrink-0">{labels[key] ?? 'הערות'}</dt><dd className="min-w-0 whitespace-pre-wrap break-words">{display(value)}</dd></div>)}</dl>}
  </section>;
}
