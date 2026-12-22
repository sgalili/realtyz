import { useState } from 'react';
import { ChevronDown, Link2, PenLine } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { ManualPropertyDialog } from '@/components/properties/ManualPropertyDialog';
import { AddPropertyDialog } from '@/components/properties/AddPropertyDialog';
import { Yad2FreeTextSearch } from '@/components/properties/Yad2FreeTextSearch';
import { ENTITY_ICONS } from '@/lib/entityIcons';
import { cleanYad2Paste } from '@/lib/yad2ImportLinks';

type Target = 'sale' | 'rent' | 'found';
const TARGETS = [['sale', 'נכס למכירה', 'saleProperties'], ['rent', 'נכס להשכרה', 'rentProperties'], ['found', 'נכס שמצאתי', 'foundProperties']] as const;

/** Nested intake preserves the mounted campaign and its unsent content. Opens on the Yad2 link, with the property type chosen first. */
export function CampaignPropertyIntake({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; onCreated: () => void }) {
  const ws = useActiveWorkspaceOwnerId();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'manual' | 'import' | null>(null);
  const [target, setTarget] = useState<Target>('sale');
  const [yad2Open, setYad2Open] = useState(true);
  const [tab, setTab] = useState<'url' | 'search'>('url');
  const [url, setUrl] = useState('');
  const close = () => { setMode(null); setUrl(''); setTab('url'); setYad2Open(true); onOpenChange(false); };
  // The imported ad lands where the broker chose: the office's sale or rent properties, or "found".
  const markImported = async () => {
    if (!ws || !url) return;
    const { data } = await (supabase.from('listings') as any).select('id,features').eq('workspace_owner_id', ws).eq('source_url', url).order('updated_at', { ascending: false }).limit(1);
    const row = data?.[0] as { id: string; features: Record<string, unknown> | null } | undefined;
    if (!row) return;
    await (supabase.from('listings') as any).update({ features: { ...(row.features ?? {}), office_listing: target !== 'found' }, ...(target === 'found' ? {} : { deal_type: target }) }).eq('id', row.id);
    ['found-listings', 'sidebar-counts'].forEach(k => void queryClient.invalidateQueries({ queryKey: [k] }));
  };
  const complete = async () => { if (mode === 'import') await markImported().catch(() => {}); close(); onCreated(); };
  return <>
    <Dialog open={open && mode === null} onOpenChange={value => { if (!value) close(); }}>
      <DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>הוספת נכס</DialogTitle><DialogDescription>בוחרים את סוג הנכס, ואז מייבאים מיד2 או מזינים ידנית</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <div role="radiogroup" aria-label="סוג הנכס" className="grid grid-cols-3 gap-2">
            {TARGETS.map(([value, label, entity]) => { const E = ENTITY_ICONS[entity]; const on = target === value; return (
              <button key={value} type="button" role="radio" aria-checked={on} onClick={() => setTarget(value)}
                className={`flex flex-col items-center gap-1 rounded-xl border-2 px-1 py-2.5 text-sm font-bold transition ${on ? 'border-success bg-success/10' : 'border-border bg-background hover:bg-muted/50'}`}>
                <E.icon className={`h-5 w-5 ${E.color}`} aria-hidden />{label}
              </button>); })}
          </div>
          <section className="rounded-xl border border-border bg-card">
            <button type="button" aria-expanded={yad2Open} onClick={() => setYad2Open(v => !v)} className="flex w-full items-center gap-2 px-4 py-3 text-start text-base font-bold">
              <Link2 className="h-5 w-5 text-primary" aria-hidden />יבוא מודעה מיד 2
              <ChevronDown className={`ms-auto h-4 w-4 text-muted-foreground transition-transform ${yad2Open ? 'rotate-180' : ''}`} aria-hidden />
            </button>
            {yad2Open && <div className="space-y-3 px-4 pb-4">
              <div role="tablist" className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1">
                <button type="button" role="tab" aria-selected={tab === 'url'} className={`rounded px-2 py-1.5 text-sm font-semibold ${tab === 'url' ? 'bg-background shadow-xs' : 'text-muted-foreground'}`} onClick={() => setTab('url')}>הדבקת קישור מיד2</button>
                <button type="button" role="tab" aria-selected={tab === 'search'} className={`rounded px-2 py-1.5 text-sm font-semibold ${tab === 'search' ? 'bg-background shadow-xs' : 'text-muted-foreground'}`} onClick={() => setTab('search')}>חיפוש חופשי ביד2</button>
              </div>
              {tab === 'search'
                ? <Yad2FreeTextSearch importing={false} onImport={value => { setUrl(value); setMode('import'); }} />
                : <>
                  <Input dir="ltr" type="url" autoFocus value={url} onChange={e => setUrl(cleanYad2Paste(e.target.value))} aria-label="קישור למודעה ביד2"
                    placeholder="לדוגמה: https://www.yad2.co.il/realestate/item/tel-aviv-area/abc123" className="h-11 text-[16px] placeholder:text-muted-foreground/35" />
                  <Button type="button" disabled={!url.trim()} onClick={() => setMode('import')} className="h-11 w-full bg-success text-base font-bold text-success-foreground hover:bg-success/90">יבוא המודעה</Button>
                </>}
            </div>}
          </section>
          <Button type="button" variant="outline" className="h-11 w-full gap-2 text-base" onClick={() => setMode('manual')}><PenLine className="h-4 w-4" />הזנה ידנית</Button>
        </div>
      </DialogContent>
    </Dialog>
    {open && mode === 'manual' && <ManualPropertyDialog open onOpenChange={value => { if (!value) close(); }} onCreated={() => void complete()} />}
    {open && mode === 'import' && <AddPropertyDialog open initialText={url} autoHydrate={!!url} defaultSource="yad2" onOpenChange={value => { if (!value) close(); }} onCreated={() => void complete()} />}
  </>;
}
