import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Loader2, Users } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { matchClientsForProperty, type ClientMatchResult } from '@/lib/clientMatching.functions';

/** Action-row icon: exact buyers/renters for one property, with the reason for every match. */
export function ClientMatchButton({ listingId, leadId }: { listingId?: string; leadId?: string }) {
  const workspaceId = useActiveWorkspaceOwnerId();
  const run = useServerFn(matchClientsForProperty);
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(10);
  const match = useMutation({ mutationFn: (): Promise<ClientMatchResult> => run({ data: { workspaceId: workspaceId ?? '', ...(listingId ? { listingId } : {}), ...(leadId ? { leadId } : {}) } }) });
  const result = match.data;
  const kindLabel = result?.property?.dealType === 'rent' ? 'שוכרים' : 'קונים';
  return <>
    <button type="button" aria-label="התאמת קונים ושוכרים" title="התאמת קונים ושוכרים לנכס" disabled={!workspaceId} onClick={(e) => { e.stopPropagation(); setOpen(true); setVisible(10); match.mutate(); }} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-transparent text-primary transition-colors hover:bg-primary/10 disabled:opacity-50">
      <Users className="h-[23px] w-[23px]" strokeWidth={1.8} />
    </button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent dir="rtl" className="max-w-2xl max-h-[85vh] overflow-y-auto">
      <DialogHeader><DialogTitle>לקוחות מתאימים לנכס</DialogTitle></DialogHeader>
      {match.isPending && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />בודק כרטיסים, דרישות ושיחות…</p>}
      {match.isError && <p className="text-sm text-destructive">{match.error instanceof Error ? match.error.message : 'ההתאמה נכשלה'}</p>}
      {result && result.missingPropertyFacts.length > 0 && <p className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-sm text-destructive">לא בוצעה התאמה: חסרים בנכס {result.missingPropertyFacts.join(', ')}.</p>}
      {result && !result.missingPropertyFacts.length && <>
        <p className="text-sm text-muted-foreground">נבדקו {result.checked.toLocaleString('en-US')} {kindLabel}. {result.matches.length ? `${result.matches.length.toLocaleString('en-US')} התאמות מדויקות.` : 'אין התאמה מדויקת.'}{result.skippedMissingData ? ` ${result.skippedMissingData.toLocaleString('en-US')} כרטיסים דולגו כי חסרים בהם עיר, תקציב או סוג עסקה.` : ''}</p>
        <ul className="divide-y divide-border">{result.matches.slice(0, visible).map((m) => <li key={m.leadId} className="flex flex-wrap items-center gap-2 py-2">
          <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{m.name || 'ללא שם'}</span><span className="block text-xs text-success">התאמה: {m.reasons.join(' · ')}</span></span>
          <Button variant="outline" size="sm" asChild><Link to="/lead-crm/$leadId" params={{ leadId: m.leadId }}>לכרטיס</Link></Button>
          {m.phone && <Button variant="outline" size="sm" asChild><a href={`https://wa.me/${m.phone}`} target="_blank" rel="noopener noreferrer">וואטסאפ</a></Button>}
        </li>)}</ul>
        {result.matches.length > visible && <Button variant="outline" className="w-full" onClick={() => setVisible((v) => v + 10)}>טען 10 נוספות</Button>}
      </>}
    </DialogContent></Dialog>
  </>;
}
