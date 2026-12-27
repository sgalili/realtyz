import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check, Plus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAppMode } from '@/hooks/useAppMode';
import { useAffiliateLicense } from '@/hooks/useAffiliateLicense';
import { fetchPartnerCampaignInventory } from '@/lib/partnerCampaignInventory';
import { projectCampaignTargets } from '../../../supabase/functions/_shared/projectCampaignTargets';
import { campaignMessagePropertyLabel, type CampaignMessageProperty } from '@/lib/campaignMessageProperty';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CampaignPropertyIntake } from './CampaignPropertyIntake';

export function CampaignMessagePropertyPicker({ value, onChange, inline = false, title }: {
  inline?: boolean;
  title?: ReactNode;
  value: CampaignMessageProperty | null;
  onChange: (property: CampaignMessageProperty | null) => void;
}) {
  const workspaceId = useActiveWorkspaceOwnerId();
  const { isPartnerMode } = useAppMode();
  const { level4Unlocked } = useAffiliateLicense();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [properties, setProperties] = useState<CampaignMessageProperty[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    // Reset only on an access-scope change, never on a parent callback refresh.
    setOpen(false); setQuery(''); setProperties([]); onChangeRef.current(null);
  }, [workspaceId, isPartnerMode, level4Unlocked]);

  useEffect(() => {
    if ((!open && !inline) || !workspaceId) return;
    let cancelled = false;
    setLoading(true); setFailed(false);
    void (async () => {
      try {
        const rows: CampaignMessageProperty[] = [];
        if (isPartnerMode) rows.push(...await fetchPartnerCampaignInventory(level4Unlocked));
        else {
          for (let from = 0; ; from += 1000) {
            const { data, error } = await supabase.from('listings')
              .select('id, property_title, address, city, rooms, sqm, asking_price, deal_type, image_url, media_photos').eq('workspace_owner_id', workspaceId)
              .order('created_at', { ascending: false }).range(from, from + 999);
            if (error) throw error;
            rows.push(...data);
            if (data.length < 1000) break;
          }
          for (let from = 0; ; from += 1000) {
            const { data, error } = await supabase.from('developer_projects').select('*')
              .eq('workspace_owner_id', workspaceId).order('created_at', { ascending: false }).range(from, from + 999);
            if (error) throw error;
            rows.push(...data.flatMap(project => projectCampaignTargets(project)).map(target => ({
              id: target.id,
              property_title: target.property_title,
              address: typeof target.address === 'string' ? target.address : null,
              city: typeof target.city === 'string' ? target.city : null,
            })));
            if (data.length < 1000) break;
          }
        }
        if (!cancelled) setProperties(Array.from(new Map(rows.map(row => [row.id, row])).values()));
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [open, inline, workspaceId, isPartnerMode, level4Unlocked, refresh]);

  const visible = properties.filter(property => campaignMessagePropertyLabel(property).toLowerCase().includes(query.trim().toLowerCase()));
  const inventory = <div className="space-y-2">
      <div className="max-h-64 overflow-y-auto">
        {loading ? <p className="p-3 text-sm text-muted-foreground">טוען נכסים…</p>
          : failed ? <p className="p-3 text-sm text-destructive">טעינת המאגר נכשלה. סגרו ופתחו שוב כדי לנסות מחדש.</p>
          : visible.length === 0 ? (value ? <p className="p-3 text-sm text-muted-foreground">לא נמצאו נכסים תואמים לחיפוש</p> : null)
          : visible.map(property => <Button key={property.id} type="button" variant="ghost"
            className="h-auto min-h-10 w-full justify-between gap-2 text-right text-[17px]" onClick={() => { onChange(property); setOpen(false); }}>
            <span className="min-w-0 truncate">{campaignMessagePropertyLabel(property)}</span>
            {value?.id === property.id && <Check className="h-4 w-4 shrink-0" />}
          </Button>)}
      </div>
      <div className="border-t border-border pt-2"><Button type="button" variant="ghost" className="w-full gap-1.5 font-semibold text-success" onClick={() => { setOpen(false); setIntakeOpen(true); }}><Plus className="h-4 w-4" />הוספת נכס חדש</Button></div>
  </div>;
  const intake = <CampaignPropertyIntake open={intakeOpen} onOpenChange={setIntakeOpen} onCreated={() => { setRefresh(value => value + 1); setQuery(''); setOpen(true); }} />;
  if (inline) return <section aria-label="נכסים לקמפיין" className="space-y-3">
    {title}
    <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><Button type="button" variant="outline" role="combobox" aria-expanded={open} aria-label="פתיחת רשימת הנכסים" className="h-12 w-full justify-between gap-2 px-3 text-right text-base font-semibold">
      <span className="min-w-0 truncate">{value ? campaignMessagePropertyLabel(value) : loading ? 'טוען נכסים…' : `בחירה מתוך ${properties.length.toLocaleString('he-IL')} נכסים`}</span>
      <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground" />
    </Button></PopoverTrigger><PopoverContent dir="rtl" align="center" className="w-[var(--radix-popover-trigger-width)] p-2">
      <Input value={query} onChange={event => setQuery(event.target.value)} placeholder="חיפוש נכס" aria-label="חיפוש נכס" className="mb-2 text-right" />
      {inventory}
    </PopoverContent></Popover>
    {intake}
  </section>;
  return <><Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <Button type="button" variant="outline" role="combobox" aria-expanded={open}
        aria-label="בחירת נכס לקמפיין" className="w-full justify-between gap-2 text-right text-[17px] font-bold">
        <span className="min-w-0 truncate">{value ? campaignMessagePropertyLabel(value) : 'בחירת נכס'}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" dir="rtl" className="w-[var(--radix-popover-trigger-width)] p-2">
      <Input value={query} onChange={event => setQuery(event.target.value)} placeholder="חיפוש נכס" aria-label="חיפוש נכס" className="mb-2" />
      {inventory}
    </PopoverContent>
  </Popover>{intake}</>;
}