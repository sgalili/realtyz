import { parseBuyerBudget } from '@/lib/buyerBudget';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { PropertyAttributeControls } from '@/components/properties/PropertyAttributeControls';
import { propertyTypeOptions as types, formattedNumber } from '@/lib/propertyAttributes';
const valueLabels: Record<string,string> = {unknown:'לא צוין',cash:'מזומן',mortgage:'משכנתא'};
const internalKeys = new Set(['lead_kind','deal_side','listing_type','source','lead_source','budget_range','property_type','extra_fields','homely_raw','rita_last_call','financing']);
const labels: Record<string,string> = {budget_min:'תקציב מינימלי',budget_max:'תקציב',rooms:'חדרים',rooms_min:'מינימום חדרים',rooms_max:'מקסימום חדרים',sqm:'שטח במ״ר',sqm_min:'מינימום שטח',sqm_max:'מקסימום שטח',parking:'חניה',elevator:'מעלית',balcony:'מרפסת',mamad:'ממ״ד',storage:'מחסן',accessibility:'נגישות',requirements:'דרישות',financing:'מימון',move_in_date:'כניסה',preferred_area:'אזור מבוקש',cities:'ערים',neighborhoods:'שכונות',floor:'קומה',floor_min:'קומה מינימלית',floor_max:'קומה מקסימלית',pets:'בעלי חיים',furnished:'ריהוט',raw_details:'פרטים שנמסרו'};
export function BuyerRequirements({ leadId,workspaceId,preferences,address,fullName,kind = 'buyer' }: {leadId:string;workspaceId:string;preferences:Record<string,unknown>;address?:string | null;fullName:string;kind?:string}) {
  const queryClient = useQueryClient();
  const save = async (key:string,value:unknown) => {
    const patch = key === 'budget' ? parseBuyerBudget(value) : key === 'attributes' && value && typeof value === 'object' ? value : { [key]:value };
    if (!patch) { toast.error('תקציב לא תקין'); return; }
    try {
      const current = await supabase.from('leads').select('preferences').eq('id',leadId).eq('workspace_owner_id',workspaceId).single();
      if (current.error) throw current.error;
      const prefs = current.data.preferences && typeof current.data.preferences === 'object' && !Array.isArray(current.data.preferences) ? current.data.preferences : {};
      const result = await supabase.from('leads').update({ preferences:JSON.parse(JSON.stringify({ ...prefs,...patch })) }).eq('id',leadId).eq('workspace_owner_id',workspaceId);
      if (result.error) throw result.error;
      for (const key of ['leads-infinite','lead-single','buyer-search']) void queryClient.invalidateQueries({ queryKey:[key] });
    } catch { toast.error('שמירת הפרט נכשלה'); }
  };
  const type = String(preferences['property_type'] ?? '');
  const options = type && !types.some(t => t.value === type) ? [...types,{value:type,label:type}] : types;
  const numericKeys = ['budget_min','budget_max','rooms','rooms_min','rooms_max','sqm','sqm_min','sqm_max'];
  const display = (value:unknown):string => Array.isArray(value) ? value.map(display).join(' · ') : value && typeof value === 'object' ? Object.entries(value).map(([k,v]) => `${labels[k] ?? k}: ${display(v)}`).join(' · ') : value === true ? 'כן' : value === false ? 'לא' : valueLabels[String(value)] ?? formattedNumber(value);
  const owner = kind === 'seller' || kind === 'landlord';
  const sectionTitle = owner ? `פרטי הנכס של ${fullName}` : `הדרישות של ${fullName}`;
  return <section className="space-y-3 border-t border-border pt-4" aria-label={sectionTitle}><h3 className="text-base font-semibold">{sectionTitle}</h3>
    {address && <p className="text-sm"><span className="font-medium text-muted-foreground">רחוב / אזור: </span>{address}</p>}
    <div className="grid grid-cols-2 gap-3"><div className="space-y-1"><Label>סוג נכס</Label><Select value={type} onValueChange={value => void save('property_type',value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{options.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent></Select></div>
      {kind === 'buyer' && <div className="space-y-1"><Label>מימון</Label><Select value={String(preferences['financing'] ?? 'unknown')} onValueChange={value => void save('financing',value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(valueLabels).map(([value,label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>}
      {['buyer','renter'].includes(kind) && <div className="space-y-1"><Label htmlFor={`buyer-${leadId}-budget`}>{kind === 'renter' ? 'שכר דירה מקסימלי' : 'תקציב'}</Label><Input id={`buyer-${leadId}-budget`} dir="ltr" inputMode="text" key={`${preferences['budget_min']}:${preferences['budget_max']}:${preferences['budget_range']}`} defaultValue={formattedNumber(preferences['budget_min'] != null && preferences['budget_max'] != null ? `${Number(preferences['budget_min']).toLocaleString('en-US')}-${Number(preferences['budget_max']).toLocaleString('en-US')}` : String(preferences['budget_range'] ?? (preferences['budget_max'] != null ? Number(preferences['budget_max']).toLocaleString('en-US') : '')))} onChange={event => { event.target.value = formattedNumber(event.target.value.replace(/,/g,'')); }} onBlur={event => { const parsed = parseBuyerBudget(event.target.value); if (!parsed) { toast.error('תקציב לא תקין'); return; } if (parsed.budget_min !== (preferences['budget_min'] ?? null) || parsed.budget_max !== (preferences['budget_max'] ?? null) || parsed.budget_range !== (preferences['budget_range'] ?? null)) void save('budget',event.target.value); }} /></div>}
      {numericKeys.filter(key => !key.startsWith('budget') && (['rooms','sqm'].includes(key) || preferences[key] !== undefined)).map(key => <div key={key} className="space-y-1"><Label htmlFor={`buyer-${leadId}-${key}`}>{labels[key]}</Label><Input id={`buyer-${leadId}-${key}`} key={`${leadId}:${key}:${preferences[key]}`} type="text" dir="ltr" inputMode="decimal" defaultValue={formattedNumber(preferences[key])} onChange={e => { e.target.value = formattedNumber(e.target.value.replace(/,/g,'')); }} onBlur={e => { const value = e.target.value === '' ? null : Number(e.target.value.replace(/,/g,'')); if (value !== (preferences[key] ?? null)) void save(key,value); }} /></div>)}
    </div>
    <PropertyAttributeControls value={preferences} onChange={patch => void save('attributes',patch)} />
    <dl className="space-y-1 text-sm">{Object.entries(preferences).filter(([key,value]) => (labels[key] || key === 'notes') && !internalKeys.has(key) && !numericKeys.includes(key) && value !== null && value !== '').map(([key,value]) => <div key={key} className="flex gap-3 items-start"><dt className="text-muted-foreground shrink-0">{labels[key] ?? 'הערות'}</dt><dd className="min-w-0 whitespace-pre-wrap break-words">{display(value)}</dd></div>)}</dl>
  </section>;
}