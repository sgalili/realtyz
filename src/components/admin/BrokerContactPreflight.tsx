import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ClipboardList, Loader2, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { getBrokerContactPreflight } from '@/lib/brokerContactPreflight.functions';
import { brokerContactPreflightSummary, brokerContactReviewPageSize, brokerContactReviewState, discoveryMobile } from '@/lib/brokerContactPreflight';

const labels = {
  no_source: 'אין מודעת יד 2 שמורה',
  no_reply_number: 'תשובה קודמת ללא מספר',
  active: 'קיימת בדיקה פעילה',
  html_checked: 'המודעה נבדקה ללא מספר גלוי',
  awaiting_approval: 'ממתין לבחירת מסלול ואישור',
};

export function BrokerContactPreflight() {
  const gate = useSuperAdminGate();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const read = useServerFn(getBrokerContactPreflight);
  const report = useQuery({ queryKey: ['broker-contact-preflight', gate.uid], queryFn: () => read(), enabled: gate.enabled && open, staleTime: 30000, retry: false });
  const rows = report.data?.rows ?? [];
  const summary = brokerContactPreflightSummary(rows);
  const needle = search.trim().toLocaleLowerCase('he');
  const filtered = rows.filter(row => !needle || `${row.full_name ?? ''} ${row.phone ?? ''} ${row.user_id} ${row.source_url ?? ''}`.toLocaleLowerCase('he').includes(needle));
  const pages = Math.max(1, Math.ceil(filtered.length / brokerContactReviewPageSize));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * brokerContactReviewPageSize, (current + 1) * brokerContactReviewPageSize);
  return <>
    <Button variant="ghost" size="icon" className="h-8 w-7" aria-label="דוח מקדים לאיתור מספרים" title="דוח מקדים לאיתור מספרים" onClick={() => setOpen(true)}><ClipboardList className="h-4 w-4" /></Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="flex max-h-[85dvh] max-w-2xl flex-col overflow-hidden text-right">
        <DialogHeader><DialogTitle>בדיקה מקדימה לאיתור מספרים</DialogTitle><DialogDescription>כרטיסי מתווכים ללא מספר וואטסאפ שמור</DialogDescription></DialogHeader>
        {report.isLoading ? <p role="status" className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />טעינת כרטיסים ותוצאות קודמות</p> : report.isError ? <p role="alert" className="text-destructive">{report.error.message}</p> : report.data && <>
          <p className="text-sm">{summary.total} כרטיסים, {summary.source} עם מודעת יד 2, {summary.mobile} עם נייד שמור, {summary.noSource} ללא מקור.</p>
          <p className="text-sm text-muted-foreground">המסלול הקיים הוא וואטסאפ של יד 2, לא הצ׳אט באתר. פנייה חדשה מחייבת אישור של הנמען והתוכן המלא.</p>
          <p className="text-sm text-muted-foreground">{summary.htmlChecked} נבדקו ללא מספר גלוי במודעה. {summary.noReplyNumber} עם תשובה קודמת ללא מספר. אין בכך אישור לשליחה נוספת.</p>
          <Input aria-label="חיפוש בדוח האיתור" placeholder="חיפוש לפי שם, מספר או מודעה" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} />
          <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-border" aria-label="כרטיסים בדוח האיתור">
            {visible.map(row => <article key={row.user_id} className="space-y-1 py-3 text-sm">
              <div className="flex items-start justify-between gap-3"><span className="min-w-0 break-words font-medium">{row.full_name || 'שם לא זמין'}</span><span dir="ltr" className="shrink-0">{discoveryMobile(row.phone) || 'נייד לא זמין'}</span></div>
              <p className="text-muted-foreground">{labels[brokerContactReviewState(row)]}</p>
              {row.source_url && <a href={row.source_url} target="_blank" rel="noopener noreferrer" className="text-primary underline">פתיחת המודעה ביד 2</a>}
              {row.inquiry_text && <details><summary className="cursor-pointer text-muted-foreground">פרטי פנייה שנשמרה בעבר</summary><p dir="ltr" className="mt-2 text-right">נמען: {discoveryMobile(row.inquiry_target) || 'לא זמין'}</p><p className="whitespace-pre-wrap break-words">{row.inquiry_text}</p></details>}
            </article>)}
            {!filtered.length && <p className="py-3 text-muted-foreground">אין כרטיסים מתאימים</p>}
          </div>
          <div className="flex items-center justify-between gap-2">
            <Button variant="ghost" size="icon" aria-label="מנה קודמת בדוח" disabled={current === 0} onClick={() => setPage(current - 1)}><ChevronRight className="h-4 w-4" /></Button>
            <span role="status" className="text-sm">מנה {current + 1} מתוך {pages}</span>
            <Button variant="ghost" size="icon" aria-label="מנה הבאה בדוח" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}><ChevronLeft className="h-4 w-4" /></Button>
          </div>
        </>}
      </DialogContent>
    </Dialog>
  </>;
}