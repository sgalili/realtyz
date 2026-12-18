import { BrokerImportSelection } from './BrokerImportSelection';
import { SearchReveal } from '@/components/ui/search-reveal';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { hydrateSessionQueries, persistSessionQueries } from '@/lib/sessionQueryCache';

// Re-entry renders the last snapshot at once; mounted queries refresh it in the background.
const CACHED_KEYS = ['broker-contact-queue', 'broker-contact-history', 'broker-import-history', 'broker-email-states', 'admin-broker-import-jobs', 'admin-account-notes', 'admin-import-broker-counts', 'broker-gender-remaining', 'invitation-attachments', 'admin-broker-upgrade-requests', 'marketing-contacts', 'admin-import-last-completed', 'broker-wa-scanner', 'broker-whatsapp-batch', 'broker-whatsapp-bulk-targets', 'broker-whatsapp-selection', 'broker-sent-brokers', 'broker-invite-queue'] as const;
import { SlidersHorizontal, X } from 'lucide-react';
import { useSearchParams } from '@/lib/router-compat';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { adminHistoryFromParams, saveSuperAdminViewState, type AdminHistoryTab } from '@/lib/superAdminViewState';
import { useAdminImportJobs } from '@/hooks/useAdminImportJobs';
import { BrokerBatchImportCard } from './BrokerBatchImportCard';
import { BrokerContactQueueCard, usePendingInvitations, useImportHistoryRows, useSentBrokers } from './BrokerContactQueueCard';
import { emptyImportSearch } from '@/lib/adminImportPresentation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export function BrokerImportWorkspace({ active = true }: { active?: boolean }) {
  const qc = useQueryClient();
  const uid = useAuth().user?.id ?? null;
  useState(() => { hydrateSessionQueries(qc, uid); return true; });
  useEffect(() => persistSessionQueries(qc, uid, CACHED_KEYS), [qc, uid]);
  const [params, setParams] = useSearchParams();
  const activeTab = adminHistoryFromParams(params.get('history'));
  const [visited, setVisited] = useState<ReadonlySet<AdminHistoryTab>>(() => new Set([activeTab]));
  useEffect(() => { setVisited(current => current.has(activeTab) ? current : new Set([...current, activeTab])); }, [activeTab]);
  const pendingCount = usePendingInvitations(active, activeTab === 'pending').data?.brokers.length;
  const imports = useImportHistoryRows(active && activeTab === 'imports');
  const sends = useSentBrokers(active && activeTab === 'sends');
  const importCount = imports.data?.items.filter(item => item.workspace_owner_id).length ?? 0;
  const sendCount = sends.data?.brokers.length ?? 0;
  const importRunning = useAdminImportJobs(active).data?.[0]?.status === 'running';
  const [searchOpen, setSearchOpen] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [search, setSearch] = useState(emptyImportSearch);
  useEffect(() => {
    const toggle = () => setSearchOpen(value => !value);
    window.addEventListener('admin-broker-import:search', toggle);
    return () => window.removeEventListener('admin-broker-import:search', toggle);
  }, []);
  useEffect(() => {
    const report = () => window.dispatchEvent(new CustomEvent('admin-broker-import:search-state', { detail: { open: searchOpen } }));
    report();
    window.addEventListener('admin-broker-import:request-search-state', report);
    return () => { window.removeEventListener('admin-broker-import:request-search-state', report); window.dispatchEvent(new CustomEvent('admin-broker-import:search-state', { detail: { open: false } })); };
  }, [searchOpen]);
  useEffect(() => saveSuperAdminViewState({ history: activeTab }), [activeTab]);

  const selectTab = (value: string) => {
    const history: AdminHistoryTab = value === 'imports' || value === 'sends' ? value : 'pending';
    saveSuperAdminViewState({ history });
    setParams(current => {
      const next = new URLSearchParams(current);
      next.set('history', history);
      return next;
    }, { replace: true });
  };

  return <div dir="rtl" className="min-w-0">
    <SearchReveal open={searchOpen}><div className="space-y-2 pb-2 pt-[6px]">
      <div className="flex items-center gap-2"><Input aria-label="חיפוש בייבוא ובשליחות" placeholder="שם, משרד, עיר, טלפון או רישיון" value={search.text} onChange={e => setSearch(s => ({ ...s, text: e.target.value }))} />
        <Button variant="ghost" size="icon" aria-label="חיפוש מתקדם" aria-expanded={advanced} onClick={() => setAdvanced(v => !v)}><SlidersHorizontal className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" aria-label="סגירת החיפוש" onClick={() => { setSearchOpen(false);setSearch(emptyImportSearch); }}><X className="h-4 w-4" /></Button>
      </div>
      {advanced && <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Select value={search.kind} onValueChange={kind => setSearch(s => ({ ...s, kind }))}><SelectTrigger aria-label="סוג חשבון"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">כל סוגי החשבונות</SelectItem><SelectItem value="broker">מתווכים</SelectItem><SelectItem value="developer">יזמים</SelectItem><SelectItem value="marketing">חברות שיווק</SelectItem></SelectContent></Select>
        <Select value={search.channel} onValueChange={channel => setSearch(s => ({ ...s, channel }))}><SelectTrigger aria-label="ערוץ שליחה"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">כל ערוצי השליחה</SelectItem><SelectItem value="whatsapp">וואטסאפ</SelectItem><SelectItem value="email">מייל</SelectItem></SelectContent></Select>
        <Select value={search.whatsapp} onValueChange={whatsapp => setSearch(s => ({ ...s, whatsapp }))}><SelectTrigger aria-label="מספר וואטסאפ"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">כל מספרי הוואטסאפ</SelectItem><SelectItem value="saved">מספר שמור</SelectItem><SelectItem value="missing">מספר חסר</SelectItem></SelectContent></Select>
      </div>}
    </div></SearchReveal>
    <BrokerImportSelection tab={activeTab as 'pending' | 'sends' | 'imports'}>
    <Tabs value={activeTab} onValueChange={selectTab} dir="rtl" className="min-w-0">
      {/* The import page owns an exact 6px gap below the blue hero. The opaque
          pseudo-element masks that gap while the tabs remain stuck 6px down. */}
      <div data-import-tabs className="sticky top-[6px] z-30 bg-background pb-4 before:absolute before:inset-x-0 before:-top-[6px] before:h-[6px] before:bg-background before:content-['']">
        <TabsList secondary className="grid w-full min-w-0 grid-cols-3">
          <TabsTrigger value="pending" className="px-1 text-base">ממתינים ({pendingCount ?? 0})</TabsTrigger>
          <TabsTrigger value="sends" className="px-1 text-base">נשלחו ({sendCount})</TabsTrigger>
          <TabsTrigger value="imports" className="gap-1.5 px-1 text-base">{importRunning && <span aria-label="ייבוא פעיל" className="h-2 w-2 shrink-0 rounded-full bg-success" />}ייבוא ({importCount})</TabsTrigger>
        </TabsList>
        <div data-selection-slot="" className="mt-2 empty:hidden" />
      </div>
      <BrokerBatchImportCard visible={active && activeTab === 'imports'} />
      <TabsContent value="pending" forceMount={visited.has('pending') ? true : undefined} hidden={activeTab !== 'pending'} className="m-0"><BrokerContactQueueCard view="pending" search={search} active={active && activeTab === 'pending'} /></TabsContent>
      <TabsContent value="imports" forceMount={visited.has('imports') ? true : undefined} hidden={activeTab !== 'imports'} className="m-0"><BrokerContactQueueCard view="imports" search={search} active={active && activeTab === 'imports'} /></TabsContent>
      <TabsContent value="sends" forceMount={visited.has('sends') ? true : undefined} hidden={activeTab !== 'sends'} className="m-0"><BrokerContactQueueCard view="sends" search={search} active={active && activeTab === 'sends'} /></TabsContent>
    </Tabs>
    </BrokerImportSelection>
  </div>;
}
