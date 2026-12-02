import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ChevronDown } from 'lucide-react';
import { PROPERTY_BALCONY_OPTIONS, PROPERTY_VIEW_OPTIONS, PROPERTY_AIR_OPTIONS } from '@/lib/propertyFormOptions';
import { PROPERTY_PROXIMITY_OPTIONS, PROPERTY_BOOLEAN_ATTRIBUTES, normalizePropertyAttributes } from '@/lib/propertyAttributes';

export function PropertyAttributeControls({ value, onChange }: { value:Record<string,unknown>; onChange:(patch:Record<string,unknown>) => void }) {
  const attributes = normalizePropertyAttributes(value);
  const multiple = (key:string, label:string, options:string[]) => {
    const selected = Array.isArray(attributes[key]) ? attributes[key].filter((v):v is string => typeof v === 'string') : [];
    const allOptions = [...new Set([...options,...selected])];
    return <DropdownMenu dir="rtl" key={key}><DropdownMenuTrigger asChild><Button type="button" variant="outline" className="w-full min-w-0 justify-between font-normal" aria-label={label}><span className="truncate">{selected.length ? selected.join(', ') : label}</span><ChevronDown className="h-4 w-4 shrink-0" /></Button></DropdownMenuTrigger><DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">{allOptions.map(option => <DropdownMenuCheckboxItem key={option} checked={selected.includes(option)} onSelect={event => event.preventDefault()} onCheckedChange={checked => { const next = checked ? [...selected,option] : selected.filter(v => v !== option); onChange({ [key]:next,...(key === 'balcony_types' ? { balcony:next.length ? true : null } : {}) }); }}>{key === 'proximity' ? `קרבה ל${option}` : option}</DropdownMenuCheckboxItem>)}</DropdownMenuContent></DropdownMenu>;
  };
  const menu = (key:string,label:string,options:readonly (readonly [string,string])[],change?:(v:string) => Record<string,unknown>) => {
    const current = attributes[key] == null ? 'unspecified' : String(attributes[key]);
    const items = options.some(([v]) => v === current) || current === 'unspecified' ? options : [...options,[current,current] as const];
    return <Select key={key} value={current} onValueChange={v => onChange(v === 'unspecified' ? { [key]:null,...(key === 'parking_count' ? {parking:null} : key === 'elevator_count' ? {elevator:null} : {}) } : change ? change(v) : { [key]:v })}><SelectTrigger aria-label={label} className="min-w-0"><SelectValue placeholder={label} /></SelectTrigger><SelectContent><SelectItem value="unspecified">{label}</SelectItem>{items.map(([v,text]) => <SelectItem key={v} value={v}>{text}</SelectItem>)}</SelectContent></Select>;
  };
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
    {menu('parking_count','חניה',[['0','ללא חניה'],['1','1 חניה'],['2','2 חניות'],['3','3 חניות']],v => ({parking_count:v,parking:v !== '0'}))}
    {menu('elevator_count','מעלית',[['0','אין מעלית'],['1','מעלית אחת'],['2','2 מעליות'],['3+','3 מעליות או יותר']],v => ({elevator_count:v,elevator:v !== '0'}))}
    {multiple('balcony_types','מרפסת',PROPERTY_BALCONY_OPTIONS)}
    {menu('view_type','נוף',PROPERTY_VIEW_OPTIONS.map(v => [v,v] as const))}
    {menu('air_directions','כיווני אוויר',PROPERTY_AIR_OPTIONS.map(v => [v,v] as const))}
    {PROPERTY_BOOLEAN_ATTRIBUTES.map(([key,label]) => menu(key,label,[['true',`${label} · כן`],['false',`${label} · לא`]],v => ({[key]:v === 'true'})))}
    <div className="col-span-2 sm:col-span-3 min-w-0">{multiple('proximity','קרבה ל...',PROPERTY_PROXIMITY_OPTIONS)}</div>
  </div>;
}