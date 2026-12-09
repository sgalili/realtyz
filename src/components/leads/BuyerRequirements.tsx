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
import { Loader2, Pencil, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { enrichLeadFromHistory } from '@/lib/leadEnrichment.functions';
import { parseUnifiedRequirements, requirementsHaveChanged, requirementsToText } from '@/lib/unifiedRequirements';

const valueLabels: Record<string,string> = {unknown:'לא צוין',cash:'מזומן',mortgage:'משכנתא'};
const internalKeys = new Set(['lead_kind','deal_side','listing_type','source','lead_source','budget_range','property_type','extra_fields','homely_raw','rita_last_call','financing']);
const labels: Record<string,string> = {budget_min:'תקציב מינימלי',budget_max:'תקציב',rooms:'חדרים',rooms_min:'מינימום חדרים',rooms_max:'מקסימום חדרים',sqm:'שטח במ״ר',sqm_min:'מינימום שטח',sqm_max:'מקסימום שטח',parking:'חניה',elevator:'מעלית',balcony:'מרפסת',mamad:'ממ״ד',storage:'מחסן',accessibility:'נגישות',requirements:'דרישות',financing:'מימון',move_in_date:'כניסה',preferred_area:'אזור מבוקש',cities:'ערים',neighborhoods:'שכונות',floor:'קומה',floor_min:'קומה מינימלית',floor_max:'קומה מקסימלית',pets:'בעלי חיים',furnished:'ריהוט',raw_details:'פרטים שנמסרו'};

export function BuyerRequirements({ leadId,workspaceId,preferences,address,fullName,kind = 'buyer',matchingOnly = false }: {leadId:string;workspaceId:string;preferences:Record<string,unknown>;address?:string | null;fullName:string;kind?:string;matchingOnly?:boolean}) {
  const queryClient = useQueryClient();
  const [editingRequirements,setEditingRequirements] = useState(false);
  const [requirementsDraft,setRequirementsDraft] = useState('');
  const [savingRequirements,setSavingRequirements] = useState(false);
  const requirementsText = requirementsToText(preferences['requirements']);
  const requirementsChanged = requirementsHaveChanged(requirementsText, requirementsDraft);
  const [reviewing,setReviewing] = useState(false);
  const [preparing,setPreparing] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const runEnrichment = useServerFn(enrichLeadFromHistory);
  // The card's match button opens this panel for review instead of searching straight away.
  useEffect(() => {
    const onReview = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== leadId) return;
      setReviewing(true);
      setPreparing(true);
      window.setTimeout(() => panelRef.current?.scrollIntoView({ behavior:'smooth',block:'center' }),50);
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
  },[leadId,workspaceId,requirementsText]);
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
  return <section className="space-y-3 border-t border-border pt-4" aria-label={sectionTitle}><h3 className="text-base font-semibold">{sectionTitle}</h3>
    {address && <p className="text-sm"><span className="font-medium text-muted-foreground">רחוב / אזור: </span>{address}</p>}
    {!matchingOnly && <><div className="grid grid-cols-2 gap-3"><div className="space-y-1"><Label>סוג נכס</Label><Select value={type} onValueChange={value => void save('property_type',value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{options.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent></Select></div>
      {kind === 'buyer' && <div className="space-y-1"><Label>מימון</Label><Select value={String(preferences['financing'] ?? 'unknown')} onValueChange={value => void save('financing',value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(valueLabels).map(([value,label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>}
      {['buyer','renter'].includes(kind) && <div className="space-y-1"><Label htmlFor={`buyer-${leadId}-budget`}>{kind === 'renter' ? 'שכר דירה מקסימלי' : 'תקציב'}</Label><Input id={`buyer-${leadId}-budget`} dir="ltr" inputMode="text" key={`${preferences['budget_min']}:${preferences['budget_max']}:${preferences['budget_range']}`} defaultValue={formattedNumber(preferences['budget_min'] != null && preferences['budget_max'] != null ? `${Number(preferences['budget_min']).toLocaleString('en-US')}-${Number(preferences['budget_max']).toLocaleString('en-US')}` : String(preferences['budget_range'] ?? (preferences['budget_max'] != null ? Number(preferences['budget_max']).toLocaleString('en-US') : '')))} onChange={event => { event.target.value = formattedNumber(event.target.value.replace(/,/g,'')); }} onBlur={event => { const parsed = parseBuyerBudget(event.target.value); if (!parsed) { toast.error('תקציב לא תקין'); return; } if (parsed.budget_min !== (preferences['budget_min'] ?? null) || parsed.budget_max !== (preferences['budget_max'] ?? null) || parsed.budget_range !== (preferences['budget_range'] ?? null)) void save('budget',event.target.value); }} /></div>}
      {numericKeys.filter(key => !key.startsWith('budget') && (['rooms','sqm'].includes(key) || preferences[key] !== undefined)).map(key => <div key={key} className="space-y-1"><Label htmlFor={`buyer-${leadId}-${key}`}>{labels[key]}</Label><Input id={`buyer-${leadId}-${key}`} key={`${leadId}:${key}:${preferences[key]}`} type="text" dir="ltr" inputMode="decimal" defaultValue={formattedNumber(preferences[key])} onChange={e => { e.target.value = formattedNumber(e.target.value.replace(/,/g,'')); }} onBlur={e => { const value = e.target.value === '' ? null : Number(e.target.value.replace(/,/g,'')); if (value !== (preferences[key] ?? null)) void save(key,value); }} /></div>)}
    </div>
    <PropertyAttributeControls value={preferences} onChange={patch => void save('attributes',patch)} /></>}
    {!owner && <>{['buyer','renter'].includes(kind) && <div className="flex items-center gap-2 border-t border-border pt-4"><Search className="h-4 w-4 text-primary" /><h3 className="flex-1 text-base font-semibold">איתור נכסים להתאמה</h3></div>}
    <div ref={panelRef} className={`scroll-mt-24 rounded-xl border bg-muted/20 p-4 transition-colors ${reviewing ? 'border-2 border-success' : 'border-border'}`} aria-label="דרישות ומילות מפתח">
      {reviewing && preparing && <p className="mb-2 text-sm font-semibold text-success" role="status">אוספת דרישות מכל ההיסטוריה…</p>}
      <div className="mb-3 flex items-center gap-2">
        <h4 className="min-w-0 flex-1 text-base font-semibold">דרישות ומילות מפתח</h4>
        {!editingRequirements && <Button type="button" variant="ghost" size="icon" aria-label="עריכת דרישות ומילות מפתח" title="עריכת דרישות ומילות מפתח" onClick={() => { setRequirementsDraft(requirementsText); setEditingRequirements(true); }}><Pencil className="h-5 w-5" /></Button>}
      </div>
      {editingRequirements ? <div className="space-y-3">
        <RequirementTagsInput id={`buyer-${leadId}-requirements`} tags={parseUnifiedRequirements(requirementsDraft)} onChange={tags => setRequirementsDraft(tags.join('\n'))} placeholder="לדוגמה: דירה חדשה, מרפסת שמש, ללא תמ״א" />
        <div className="flex items-center justify-between gap-3">
          <Button type="button" variant="outline" disabled={savingRequirements} onClick={() => setEditingRequirements(false)}>ביטול</Button>
          <Button type="button" variant="success" data-primary-action="false" className="disabled:bg-success disabled:text-success-foreground disabled:opacity-100" disabled={savingRequirements || !requirementsChanged} onClick={() => void saveRequirements()}>{savingRequirements && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />}שמירת דרישות</Button>
        </div>
      </div> : requirementsText ? <div className="flex flex-wrap gap-2">{parseUnifiedRequirements(requirementsText).map(tag => <span key={tag} className="rounded-full bg-primary/10 px-3 py-1 text-base font-medium text-foreground">{tag}</span>)}</div> : null}
    </div>
    {(reviewing || ['buyer','renter'].includes(kind)) && <Button type="button" className="h-12 w-full text-lg bg-success text-success-foreground hover:bg-success/90" disabled={preparing || savingRequirements} onClick={() => void startMatching()}>{savingRequirements || preparing ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Search className="h-4 w-4" />}התחל חיפוש התאמות</Button>}</>}
    {!matchingOnly && <dl className="space-y-1 text-sm">{Object.entries(preferences).filter(([key,value]) => (labels[key] || key === 'notes') && !internalKeys.has(key) && !numericKeys.includes(key) && (owner || key !== 'requirements') && value !== null && value !== '').map(([key,value]) => <div key={key} className="flex gap-3 items-start"><dt className="text-muted-foreground shrink-0">{labels[key] ?? 'הערות'}</dt><dd className="min-w-0 whitespace-pre-wrap break-words">{display(value)}</dd></div>)}</dl>}
  </section>;
}
