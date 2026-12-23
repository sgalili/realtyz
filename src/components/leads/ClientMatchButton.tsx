import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useNavigate } from '@/lib/router-compat';
import { Input } from '@/components/ui/input';
import { useServerFn } from '@tanstack/react-start';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Loader2 } from 'lucide-react';
import { CardToolArrow, PersonPlusIcon, cardToolButtonClass } from '@/components/leads/cardTools/CardTools';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { matchClientsForProperty, type ClientMatchResult } from '@/lib/clientMatching.functions';

type ClientMatchProps = { listingId?: string; leadId?: string };

type ClientMatchButtonProps = ClientMatchProps & {
  inline?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

function useClientMatchState({ listingId, leadId }: ClientMatchProps) {
  const workspaceId = useActiveWorkspaceOwnerId();
  const run = useServerFn(matchClientsForProperty);
  const [visible, setVisible] = useState(10);
  const match = useMutation({
    mutationFn: (): Promise<ClientMatchResult> => run({
      data: {
        workspaceId: workspaceId ?? '',
        ...(listingId ? { listingId } : {}),
        ...(leadId ? { leadId } : {}),
      },
    }),
  });
  return { workspaceId, match, visible, setVisible };
}

/**
 * When the property lacks a city or a price, the details are filled right here: on a seller's card they are saved
 * to the card and the match runs again; on a listing the property opens for editing and the back arrow returns here.
 */
function MissingFactsFix({ missing, leadId, listingId, onDone }: { missing: string[]; leadId?: string; listingId?: string; onDone: () => void }) {
  const navigate = useNavigate();
  const [city, setCity] = useState('');
  const [price, setPrice] = useState('');
  const [saving, setSaving] = useState(false);
  if (listingId && !leadId) return <Button type="button" variant="success" size="sm" className="mt-2" onClick={() => navigate(`/properties/${listingId}`, { state: { returnTo: window.location.pathname + window.location.search, returnScroll: window.scrollY, openEdit: true } })}>השלמת פרטי הנכס</Button>;
  const needCity = missing.includes('עיר');
  const needPrice = missing.includes('מחיר');
  if (!needCity && !needPrice) return null;
  const save = async () => {
    if (!leadId) return;
    setSaving(true);
    try {
      const { data: row, error: readError } = await supabase.from('leads').select('preferences').eq('id', leadId).single();
      if (readError) throw readError;
      const prefs = { ...((row?.preferences ?? {}) as Record<string, unknown>) };
      const patch: Record<string, unknown> = {};
      if (needCity && city.trim()) { patch.city = city.trim(); prefs.city = city.trim(); }
      const amount = Number(price.replace(/[^\d]/g, ''));
      if (needPrice && amount > 0) prefs.asking_price = amount;
      patch.preferences = prefs;
      const { error } = await supabase.from('leads').update(patch as any).eq('id', leadId);
      if (error) throw error;
      toast.success('הפרטים נשמרו בכרטיס');
      onDone();
    } catch {
      toast.error('שמירת הפרטים נכשלה. נסו שוב.');
    } finally {
      setSaving(false);
    }
  };
  const ready = (!needCity || city.trim()) && (!needPrice || Number(price.replace(/[^\d]/g, '')) > 0);
  return <div className="mt-3 space-y-2 text-foreground">
    <p className="text-sm font-semibold">השלימו כאן ונמשיך באיתור:</p>
    {needCity && <Input aria-label="עיר הנכס" placeholder="עיר הנכס" value={city} onChange={e => setCity(e.target.value)} />}
    {needPrice && <Input aria-label="מחיר מבוקש" placeholder="מחיר מבוקש בשקלים" inputMode="numeric" dir="rtl" value={price ? Number(price.replace(/[^\d]/g, '') || 0).toLocaleString('he-IL') : ''} onChange={e => setPrice(e.target.value)} />}
    <Button type="button" variant="success" size="sm" disabled={!ready || saving} onClick={() => void save()}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}שמירה והמשך האיתור</Button>
  </div>;
}

function ClientMatchResultsBody({
  match,
  visible,
  onShowMore,
  leadId,
  listingId,
}: {
  match: UseMutationResult<ClientMatchResult, Error, void>;
  visible: number;
  onShowMore: () => void;
  leadId?: string;
  listingId?: string;
}) {
  const result = match.data;
  const kindLabel = result?.property?.dealType === 'rent' ? 'שוכרים' : 'קונים';
  return <>
    {match.isPending && <p className="flex items-center gap-2 text-base text-muted-foreground"><Loader2 className="h-5 w-5 shrink-0 animate-spin motion-reduce:animate-none" />בודק כרטיסים, דרישות ושיחות…</p>}
    {match.isError && <p className="text-base text-destructive">{match.error instanceof Error ? match.error.message : 'ההתאמה נכשלה'}</p>}
    {result && result.missingPropertyFacts.length > 0 && <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-base text-destructive"><p>לא בוצעה התאמה: חסרים בנכס {result.missingPropertyFacts.join(', ')}.</p><MissingFactsFix missing={result.missingPropertyFacts} leadId={leadId} listingId={listingId} onDone={() => match.mutate()} /></div>}
    {result && !result.missingPropertyFacts.length && <>
      <p className="text-base leading-7 text-muted-foreground">נבדקו {result.checked.toLocaleString('en-US')} {kindLabel}. {result.matches.length ? `${result.matches.length.toLocaleString('en-US')} התאמות מדויקות.` : 'אין התאמה מדויקת.'}{result.skippedMissingData ? ` ${result.skippedMissingData.toLocaleString('en-US')} כרטיסים דולגו כי חסרים בהם עיר, תקציב או סוג עסקה.` : ''}</p>
      <ul className="divide-y divide-border">{result.matches.slice(0, visible).map((m) => <li key={m.leadId} className="flex flex-wrap items-center gap-2 py-3">
        <span className="min-w-40 flex-1"><span className="block text-base font-medium">{m.name || 'ללא שם'}</span><span className="mt-1 block text-sm leading-6 text-success">התאמה: {m.reasons.join(' · ')}</span></span>
        <Button variant="outline" size="sm" asChild><Link to="/lead-crm/$leadId" params={{ leadId: m.leadId }}>לכרטיס</Link></Button>
        {m.phone && <Button variant="success" size="sm" asChild><a href={`https://wa.me/${m.phone}`} target="_blank" rel="noopener noreferrer">וואטסאפ</a></Button>}
      </li>)}</ul>
      {result.matches.length > visible && <Button variant="outline" className="mt-2 w-full" onClick={onShowMore}>טען 10 נוספות</Button>}
    </>}
  </>;
}

export function ClientMatchInlineResults(props: ClientMatchProps) {
  const { match, visible, setVisible } = useClientMatchState(props);
  const { mutate } = match;
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    mutate();
  }, [mutate]);
  return (
    <section dir="rtl" aria-label="לקוחות מתאימים לנכס" className="mt-4 w-full overflow-hidden rounded-xl border border-border bg-card shadow-none">
      <div className="max-h-[65dvh] space-y-3 overflow-y-auto overscroll-contain p-4 sm:p-5">
        <h2 data-panel-icon className="text-lg font-bold">לקוחות מתאימים לנכס</h2>
        <ClientMatchResultsBody match={match} visible={visible} onShowMore={() => setVisible(value => value + 10)} leadId={props.leadId} listingId={props.listingId} />
      </div>
    </section>
  );
}

/** Exact buyers and renters for one property, with inline results when requested. */
export function ClientMatchButton({ listingId, leadId, inline = false, open: controlledOpen, onOpenChange }: ClientMatchButtonProps) {
  const state = useClientMatchState({ ...(listingId ? { listingId } : {}), ...(leadId ? { leadId } : {}) });
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = (next: boolean) => {
    setUncontrolledOpen(next);
    onOpenChange?.(next);
  };
  const activate = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    const next = !open;
    setOpen(next);
    if (!inline && next) {
      state.setVisible(10);
      state.match.mutate();
    }
  };
  return <>
    <button type="button" aria-label="איתור קונים ושוכרים" title="איתור קונים ושוכרים לנכס" aria-expanded={open} disabled={!state.workspaceId} onClick={activate} className={cardToolButtonClass('matching', inline && open)}>
      <PersonPlusIcon className="h-[23px] w-[23px]" strokeWidth={1.8} />
      {open && inline && <CardToolArrow tone="matching" />}
    </button>
    {!inline && <Dialog open={open} onOpenChange={setOpen}><DialogContent dir="rtl" className="max-h-[85vh] max-w-2xl overflow-y-auto">
      <DialogHeader><DialogTitle>לקוחות מתאימים לנכס</DialogTitle></DialogHeader>
      <ClientMatchResultsBody match={state.match} visible={state.visible} onShowMore={() => state.setVisible(value => value + 10)} leadId={leadId} listingId={listingId} />
    </DialogContent></Dialog>}
  </>;
}
