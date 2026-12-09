import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Loader2, Users } from 'lucide-react';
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

function ClientMatchResultsBody({
  match,
  visible,
  onShowMore,
}: {
  match: UseMutationResult<ClientMatchResult, Error, void>;
  visible: number;
  onShowMore: () => void;
}) {
  const result = match.data;
  const kindLabel = result?.property?.dealType === 'rent' ? 'שוכרים' : 'קונים';
  return <>
    {match.isPending && <p className="flex items-center gap-2 text-base text-muted-foreground"><Loader2 className="h-5 w-5 shrink-0 animate-spin motion-reduce:animate-none" />בודק כרטיסים, דרישות ושיחות…</p>}
    {match.isError && <p className="text-base text-destructive">{match.error instanceof Error ? match.error.message : 'ההתאמה נכשלה'}</p>}
    {result && result.missingPropertyFacts.length > 0 && <p className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-base text-destructive">לא בוצעה התאמה: חסרים בנכס {result.missingPropertyFacts.join(', ')}.</p>}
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
        <h2 className="text-lg font-bold">לקוחות מתאימים לנכס</h2>
        <ClientMatchResultsBody match={match} visible={visible} onShowMore={() => setVisible(value => value + 10)} />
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
    <button type="button" aria-label="התאמת קונים ושוכרים" title="התאמת קונים ושוכרים לנכס" aria-expanded={open} disabled={!state.workspaceId} onClick={activate} className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-transparent text-success transition-colors hover:bg-success/10 disabled:opacity-50">
      <Users className="h-[23px] w-[23px]" strokeWidth={1.8} />
      {open && <svg aria-hidden="true" viewBox="0 0 12 7" className="absolute left-1/2 top-[calc(100%+5px)] h-2 w-3 -translate-x-1/2"><path d="M1 1 6 6 11 1" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>}
    </button>
    {!inline && <Dialog open={open} onOpenChange={setOpen}><DialogContent dir="rtl" className="max-h-[85vh] max-w-2xl overflow-y-auto">
      <DialogHeader><DialogTitle>לקוחות מתאימים לנכס</DialogTitle></DialogHeader>
      <ClientMatchResultsBody match={state.match} visible={state.visible} onShowMore={() => state.setVisible(value => value + 10)} />
    </DialogContent></Dialog>}
  </>;
}
