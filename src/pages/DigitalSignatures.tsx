import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ChevronDown, Clock, FileText, Link2, Plus, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import { HandSignature } from '@/components/icons/HandSignature';
import { normalizePhoneForStorage } from '@/lib/formatPhone';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { publicUrl } from '@/lib/publicUrl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { ClosingRoomDialog, DOC_TILES, DOC_TYPE_LABEL, type TemplateKey } from '@/components/dealroom/ClosingRoomDialog';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { notifyDemoReadOnly } from '@/lib/demoReadOnly';
import { isPendingSignatureStatus, signatureStatusHebrew } from '@/lib/signatureStatus';
import { useServerFn } from '@tanstack/react-start';
import { deleteSentClosingDocuments } from '@/lib/sentItems.functions';
import { canDeleteSentDocument } from '@/lib/sentItemsPolicy';
import { fetchAllPages } from '@/lib/fetchAllPages';
import VoterAvatar from '@/components/VoterAvatar';
import { SignatureClientPicker } from '@/components/signature/SignatureClientPicker';
import { canPrepareSignature, type SignatureClient } from '@/lib/signatureClientSelection';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

type Lead = SignatureClient;
type Doc = {
  id: string; title: string; status: string; template_key: string; lead_id: string | null;
  signer_name: string | null; sign_token: string | null; pdf_path: string | null; signed_pdf_path: string | null;
  sent_at: string | null; viewed_at: string | null; signed_at: string | null; created_at: string;
  approved_at: string | null; approval_note: string | null; fields: Record<string, unknown> | null;
};
type Filter = 'all' | 'pending' | 'signed' | 'approved';

const STATUS: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  draft: { label: 'טיוטה', variant: 'secondary' }, sent: { label: 'ממתין לחתימה', variant: 'outline' }, awaiting_signature: { label: 'ממתין לחתימה', variant: 'outline' },
  viewed: { label: 'נצפה, טרם נחתם', variant: 'outline' }, signed: { label: 'נחתם, ממתין לאישור', variant: 'default' },
  expired: { label: 'פג תוקף', variant: 'destructive' }, cancelled: { label: 'בוטל', variant: 'secondary' },
};
const fmt = (d: string | null) => d ? new Date(d).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const STEPS = [
  { icon: FileText, title: 'מכינים מסמך', body: 'בוחרים לקוח ומפיקים הסכם מוכן (סיור, הזמנת שירותי תיווך, שכירות) או מעלים קובץ PDF משלכם.' },
  { icon: Link2, title: 'שולחים לחתימה', body: 'הלקוח מקבל קישור אישי בווטסאפ הרשמי של TORAFF, פותח את המסמך בטלפון וחותם באצבע.' },
  { icon: ShieldCheck, title: 'מאמתים ומאשרים', body: 'המסמך החתום נשמר אוטומטית בכרטיס הלקוח. בודקים את פרטי החותם ואת הקובץ ומאשרים בלחיצה.' },
];

export default function DigitalSignatures() {
  const owner = useActiveWorkspaceOwnerId();
  return <DigitalSignaturesContent key={owner ?? 'none'} owner={owner} />;
}

function DigitalSignaturesContent({ owner }: { owner: string | null }) {
  const demo = usePublicWorkspace();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Filter>('all');
  const [leadSearch, setLeadSearch] = useState('');
  const [lead, setLead] = useState<Lead | null>(null);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [review, setReview] = useState<Doc | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  // Step 1 picks the document type (ready templates or an own PDF); the client details come after.
  const [docType, setDocType] = useState<TemplateKey | null>(null);
  const [deleteDoc, setDeleteDoc] = useState<Doc | null>(null);
  const [deleting, setDeleting] = useState(false);
  const removeDocuments = useServerFn(deleteSentClosingDocuments);
  useEffect(() => { const open = () => setComposerOpen(true); window.addEventListener('signatures:new', open); return () => window.removeEventListener('signatures:new', open); }, []);
  // From the dashboard's signatures panel: ?new=1 opens a new document, ?filter= opens one of the three counters.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const f = params.get('filter');
    if (f === 'pending' || f === 'signed' || f === 'approved') setFilter(f);
    if (params.get('new') === '1') setComposerOpen(true);
  }, []);
  const [openStep, setOpenStep] = useState<number | null>(null);
  const [tourPrefill, setTourPrefill] = useState<{ listingId: string | null; tourId: string | null; tourDate?: string; terms?: string } | null>(null);
  // Rita's "הכנת הסכם סיור לחתימה" link opens here with the client and tour
  // pre-filled; the broker still reviews and sends explicitly.
  useEffect(() => {
    if (!owner) return;
    const params = new URLSearchParams(window.location.search);
    const leadId = params.get('lead');
    if (!leadId) return;
    const tourId = params.get('tour');
    let cancelled = false;
    void (async () => {
      const { data: found } = await supabase.from('leads').select('id,full_name,phone_number,profile_picture_url').eq('id', leadId).eq('workspace_owner_id', owner).maybeSingle();
      if (cancelled || !found) return;
      let prefill: { listingId: string | null; tourId: string | null; tourDate?: string; terms?: string } = { listingId: params.get('listing'), tourId };
      let prefillLead = found as Lead;
      if (tourId) {
        const { data: tour } = await supabase.from('property_tours').select('scheduled_at,property_address,listing_id,client_name,client_phone').eq('id', tourId).eq('owner_id', owner).maybeSingle();
        if (tour) prefillLead = { ...found, full_name: tour.client_name ?? found.full_name, phone_number: tour.client_phone ?? found.phone_number } as Lead;
        if (tour?.scheduled_at) {
          const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(tour.scheduled_at));
          prefill = { listingId: tour.listing_id ?? prefill.listingId, tourId, tourDate: parts.replace(' ', 'T'), terms: tour.property_address ? `נכסים בסיור: ${tour.property_address}` : undefined };
        }
      }
      if (cancelled) return;
      setLead(prefillLead); setTourPrefill(prefill); setTemplateOpen(true);
      window.history.replaceState(window.history.state, '', window.location.pathname);
    })();
    return () => { cancelled = true; };
  }, [owner]);
  const [guideHidden, setGuideHidden] = useState(() => { try { return localStorage.getItem('toraff-signatures-guide-hidden') === '1'; } catch { return false; } });
  const [addingLead, setAddingLead] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [savingLead, setSavingLead] = useState(false);
  const hideGuide = () => { setGuideHidden(true); try { localStorage.setItem('toraff-signatures-guide-hidden', '1'); } catch { /* ignore */ } };
  async function createLead() {
    if (demo) { notifyDemoReadOnly(); return; }
    if (!owner) return;
    const phone = normalizePhoneForStorage(newPhone);
    if (!newName.trim() || phone.replace(/\D/g, '').length < 11) { toast.error('יש להזין שם וטלפון תקין'); return; }
    setSavingLead(true);
    const { data, error } = await supabase.from('leads').insert({ full_name: newName.trim(), phone_number: phone, workspace_owner_id: owner, assigned_to: owner, status: 'new', lead_stage: 'new' } as never).select('id,full_name,phone_number,profile_picture_url').maybeSingle();
    setSavingLead(false);
    if (error || !data) { toast.error(error?.code === '23505' ? 'לקוח עם הטלפון הזה כבר קיים. חפשו אותו בשורת החיפוש.' : 'הוספת הלקוח נכשלה'); return; }
    setLead(data as Lead); setAddingLead(false); setNewName(''); setNewPhone(''); setLeadSearch('');
    toast.success('הלקוח נוסף. אפשר להמשיך לשליחת המסמך.');
  }

  const docsKey = ['signature-docs', user?.id, owner];
  const docs = useQuery({
    queryKey: docsKey, enabled: !!user && !!owner, refetchInterval: 20_000, staleTime: 0, refetchOnMount: 'always',
    queryFn: async () => fetchAllPages<Doc>((from, to) => (supabase.from('closing_documents') as any)
      .select('id,title,status,template_key,lead_id,signer_name,sign_token,pdf_path,signed_pdf_path,sent_at,viewed_at,signed_at,created_at,approved_at,approval_note,fields')
      .eq('workspace_owner_id', owner ?? '').order('created_at', { ascending: false }).range(from, to)),
  });
  const leads = useQuery({
    queryKey: ['signature-client-picker', owner], enabled: !!owner && composerOpen && !lead,
    queryFn: () => fetchAllPages<Lead>((from, to) => supabase.from('leads')
      .select('id,full_name,phone_number,profile_picture_url,lead_category')
      .eq('workspace_owner_id', owner ?? '').order('full_name').order('id').range(from, to)),
  });

  const all = docs.data ?? [];
  const counts = useMemo(() => ({
    all: all.length,
    pending: all.filter(d => isPendingSignatureStatus(d.status)).length,
    signed: all.filter(d => d.status === 'signed' && !d.approved_at).length,
    approved: all.filter(d => !!d.approved_at).length,
  }), [all]);
  const visible = all.filter(d => filter === 'all' ? true : filter === 'pending' ? isPendingSignatureStatus(d.status)
    : filter === 'signed' ? d.status === 'signed' && !d.approved_at : !!d.approved_at);
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: docsKey }),
    qc.invalidateQueries({ queryKey: ['sidebar-counts'] }),
  ]);

  async function confirmDelete() {
    if (!deleteDoc || !owner || deleting) return;
    if (demo) { notifyDemoReadOnly(); return; }
    setDeleting(true);
    try {
      const result = await removeDocuments({ data: { workspace: owner, ids: [deleteDoc.id] } });
      await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['sidebar-counts'] })]);
      toast.success('המסמך והקבצים המצורפים נמחקו לצמיתות');
      if (result.filesWarning) toast.warning('הרשומה הוסרה, אך נדרש ניקוי נוסף של הקובץ באחסון');
      setDeleteDoc(null);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'מחיקת המסמך נכשלה'); }
    finally { setDeleting(false); }
  }

  async function openFile(path: string | null) {
    if (demo) { notifyDemoReadOnly(); return; }
    if (!path) { toast.error('אין קובץ זמין למסמך הזה'); return; }
    const { data, error } = await supabase.storage.from('closing-docs').createSignedUrl(path, 300);
    if (error || !data?.signedUrl) { toast.error('לא ניתן לפתוח את הקובץ'); return; }
    window.open(data.signedUrl, '_blank', 'noopener');
  }

  const [pendingUpload, setPendingUpload] = useState<{ id: string; path: string; name: string } | null>(null);
  const [sendingUpload, setSendingUpload] = useState(false);
  async function confirmUploadSend() {
    if (demo) { notifyDemoReadOnly(); return; }
    if (!pendingUpload || sendingUpload) return;
    setSendingUpload(true);
    try {
      const { data, error: sendErr } = await supabase.functions.invoke('send-closing-doc', { body: { document_id: pendingUpload.id, site_url: publicUrl('').replace(/\/$/, '') } });
      if (sendErr || (data as { success?: boolean })?.success === false) {
        toast.warning('המסמך נשמר כטיוטה, אך השליחה נכשלה', { description: 'אפשר להעתיק את קישור החתימה ולשלוח ידנית.' });
      } else toast.success('המסמך נשלח לחתימה');
      setPendingUpload(null);
      await refresh();
    } finally { setSendingUpload(false); }
  }

  async function uploadAndSend(file: File) {
    if (demo) { notifyDemoReadOnly(); return; }
    if (!user || !owner || !lead) return;
    if (file.type !== 'application/pdf') { toast.error('אפשר להעלות קובץ PDF בלבד'); return; }
    if (file.size > 10 * 1024 * 1024) { toast.error('הקובץ גדול מ10MB'); return; }
    setUploading(true);
    try {
      const id = crypto.randomUUID();
      const bytes = new Uint8Array(24); crypto.getRandomValues(bytes);
      const token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
      const path = `${user.id}/${id}.pdf`;
      const up = await supabase.storage.from('closing-docs').upload(path, file, { contentType: 'application/pdf' });
      if (up.error) throw new Error('העלאת הקובץ נכשלה');
      const name = file.name.replace(/\.pdf$/i, '');
      const { error } = await supabase.from('closing_documents').insert({
        id, user_id: user.id, workspace_owner_id: owner, lead_id: lead.id, template_key: 'custom_upload',
        title: `${name} · ${lead.full_name ?? ''}`.trim(), status: 'draft', pdf_path: path, sign_token: token,
        signer_name: lead.full_name, fields: { lead_name: lead.full_name, uploaded_file_name: file.name },
      });
      if (error) throw new Error('שמירת המסמך נכשלה. ייתכן שאין לחשבון הרשאה לחדר הסגירה.');
      setPendingUpload({ id, path, name });
      await refresh();
    } catch (e) { toast.error((e as Error).message); } finally { setUploading(false); if (fileRef.current) fileRef.current.value = ''; }
  }

  return (
    <section dir="rtl" className="mx-auto max-w-4xl space-y-4 p-4">
      <Dialog open={!!pendingUpload} onOpenChange={o => { if (!o && !sendingUpload) { setPendingUpload(null); void refresh(); } }}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader><DialogTitle>סיכום לפני שליחה</DialogTitle><DialogDescription>{pendingUpload?.name} · {lead?.full_name || 'ללא שם'}</DialogDescription></DialogHeader>
          <Button variant="outline" className="gap-2" onClick={() => void openFile(pendingUpload?.path ?? null)}><HandSignature className="h-4 w-4 text-signature" />צפייה בקובץ</Button>
          <div className="flex justify-between gap-2"><Button variant="outline" disabled={sendingUpload} onClick={() => { setPendingUpload(null); void refresh(); }}>ביטול</Button><Button disabled={sendingUpload} onClick={() => void confirmUploadSend()}>{sendingUpload ? 'שולח…' : 'אישור ושליחה'}</Button></div>
        </DialogContent>
      </Dialog>
      <div className="grid grid-cols-3 gap-2">
        {([['pending', 'בתהליך', Clock, 'text-warning'], ['signed', 'לאישור', HandSignature, 'text-orange-500'], ['approved', 'אושרו', CheckCircle2, 'text-success']] as const).map(([key, label, Icon, tone]) => (
          <button key={key} type="button" onClick={() => setFilter(key)} aria-pressed={filter === key}
            className={`flex flex-col items-center gap-1 rounded-2xl border bg-card p-3 shadow-sm transition-colors ${filter === key ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-primary/40'}`}>
            <Icon className={`h-5 w-5 ${tone}`} />
            <span className="text-2xl font-extrabold leading-none text-foreground">{counts[key]}</span>
            <span className="text-xs font-medium text-muted-foreground">{label}</span>
          </button>
        ))}
      </div>

      {!guideHidden && <div className="relative rounded-2xl border border-border bg-card p-3 pe-10 shadow-sm">
        <button type="button" onClick={hideGuide} aria-label="הסתרת המדריך" className="absolute end-2 top-2 rounded-full p-1 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
        <ol className="grid gap-2 sm:grid-cols-3">
          {STEPS.map((s, i) => <li key={s.title}>
            <button type="button" onClick={() => setOpenStep(openStep === i ? null : i)} aria-expanded={openStep === i} className="flex w-full items-center gap-2 text-start">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center text-primary"><s.icon className="h-4 w-4" /></span>
              <span className="flex-1 text-sm font-bold">{i + 1}. {s.title}</span>
              <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${openStep === i ? 'rotate-180' : ''}`} />
            </button>
            {openStep === i && <p className="mt-1 ps-10 text-xs leading-snug text-muted-foreground">{s.body}</p>}
          </li>)}
        </ol>
      </div>}

      {!composerOpen ? (
        <div className="flex justify-center"><Button onClick={() => setComposerOpen(true)} className="h-9 w-40 gap-2 px-2 bg-success text-base text-success-foreground hover:bg-success/90"><Plus className="h-4 w-4" />מסמך חדש לחתימה</Button></div>
      ) : (
      <Card className="rounded-2xl border-border shadow-sm"><CardContent className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-lg font-bold"><HandSignature className="h-5 w-5 text-signature" />מסמך חדש לחתימה</p>
          <button type="button" onClick={() => { setComposerOpen(false); setDocType(null); }} aria-label="סגירה" className="rounded-full p-1 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
        </div>
        <div role="radiogroup" aria-label="סוג המסמך" className="grid grid-cols-5 gap-1.5">
          {DOC_TILES.map(({ value, label, icon: Icon }) => {
            const chosen = docType === value;
            return <button key={value} type="button" role="radio" aria-checked={chosen} title={DOC_TYPE_LABEL[value]} onClick={() => setDocType(value)} className={`flex min-h-[68px] min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-0.5 py-1.5 text-[11px] font-semibold leading-tight transition-colors sm:text-xs ${chosen ? 'border-[#f97316] bg-[#f97316] text-white' : 'border-input bg-background text-foreground hover:bg-muted'}`}><Icon className={`h-5 w-5 ${chosen ? 'text-white' : 'text-[#f97316]'}`} />{label}</button>;
          })}
          <button type="button" role="radio" aria-checked={docType === 'custom_pdf'} title="הוספת מסמך PDF" onClick={() => setDocType('custom_pdf')} className={`flex min-h-[68px] min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-0.5 py-1.5 text-[11px] font-semibold leading-tight transition-colors sm:text-xs ${docType === 'custom_pdf' ? 'border-[#f97316] bg-[#f97316] text-white' : 'border-dashed border-input bg-background text-foreground hover:bg-muted'}`}><Plus className={`h-5 w-5 ${docType === 'custom_pdf' ? 'text-white' : 'text-[#f97316]'}`} />PDF משלי</button>
        </div>
        {docType && (lead ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
            <span className="flex items-center gap-2"><VoterAvatar fullName={lead.full_name} profilePictureUrl={lead.profile_picture_url} className="h-8 w-8" /><span><span className="font-semibold">{lead.full_name || 'ללא שם'}</span> <span className="text-sm text-muted-foreground" dir="ltr">{lead.phone_number}</span></span></span>
            <Button variant="ghost" size="sm" onClick={() => setLead(null)}>החלפת לקוח</Button>
          </div>
        ) : addingLead ? (
          <div className="space-y-2 rounded-lg border border-border p-3">
            <Input value={newName} onChange={e => setNewName(e.target.value)} placeholder="שם מלא" aria-label="שם הלקוח" />
            <Input value={newPhone} onChange={e => setNewPhone(e.target.value)} placeholder="טלפון" dir="ltr" inputMode="tel" aria-label="טלפון הלקוח" />
            <div className="flex justify-between gap-2"><Button variant="outline" size="sm" onClick={() => setAddingLead(false)}>ביטול</Button><Button size="sm" disabled={savingLead} onClick={() => void createLead()}>{savingLead ? 'שומר…' : 'הוספה והמשך'}</Button></div>
          </div>
        ) : (
          <SignatureClientPicker clients={leads.data ?? []} loading={leads.isLoading} error={leads.isError} onRetry={() => void leads.refetch()} search={leadSearch} onSearch={setLeadSearch} onSelect={client => { setLead(client); setLeadSearch(''); }} onAdd={() => { setAddingLead(true); if (leadSearch.trim() && !/\d/.test(leadSearch)) setNewName(leadSearch.trim()); else if (/\d/.test(leadSearch)) setNewPhone(leadSearch.trim()); }} />
        ))}
        {docType && canPrepareSignature(lead) && <div className="flex justify-center">
          {docType === 'custom_pdf'
            ? <Button disabled={!lead || uploading} onClick={() => { if (demo) notifyDemoReadOnly(); else fileRef.current?.click(); }} className="h-10 min-w-[180px] gap-2 bg-success text-success-foreground hover:bg-success/90"><Upload className="h-4 w-4" />{uploading ? 'מעלה…' : 'בחירת קובץ PDF'}</Button>
            : <Button onClick={() => setTemplateOpen(true)} className="h-10 min-w-[180px] gap-2 bg-success text-success-foreground hover:bg-success/90"><HandSignature className="h-4 w-4" />המשך: {DOC_TYPE_LABEL[docType]}</Button>}
        </div>}
        <input ref={fileRef} type="file" accept="application/pdf" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void uploadAndSend(f); }} />
      </CardContent></Card>
      )}

      <div className="space-y-3 pt-4">
        <Tabs value={filter} onValueChange={v => setFilter(v as Filter)}>
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="all">הכל ({counts.all})</TabsTrigger>
            <TabsTrigger value="pending">בתהליך ({counts.pending})</TabsTrigger>
            <TabsTrigger value="signed">לאישור ({counts.signed})</TabsTrigger>
            <TabsTrigger value="approved">אושרו ({counts.approved})</TabsTrigger>
          </TabsList>
        </Tabs>
        {docs.isLoading ? <p role="status">טוען מסמכים…</p> : docs.isError ? <Button variant="outline" onClick={() => void docs.refetch()}>ניסיון נוסף</Button>
          : visible.length === 0 ? <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border py-10 text-center text-muted-foreground"><FileText className="h-8 w-8 text-primary/60" /><p>אין מסמכים כאן עדיין</p><p className="text-xs">בחרו לקוח למעלה ושלחו את המסמך הראשון לחתימה</p></div> : (
          <ul className="space-y-2">{visible.map(d => {
            const st = d.approved_at ? { label: 'אושר', variant: 'default' as const } : STATUS[d.status] ?? { label: signatureStatusHebrew(d.status), variant: 'secondary' as const };
            return <li key={d.id} className="rounded-xl border border-border/70 bg-card p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="break-words font-semibold">{d.title}</p>
                  <p className="text-sm text-muted-foreground">{d.signed_at ? `נחתם ${fmt(d.signed_at)}` : d.sent_at ? `נשלח ${fmt(d.sent_at)}` : `נוצר ${fmt(d.created_at)}`}</p>
                </div>
                <Badge variant="outline" className={`gap-1 border-border font-medium ${d.approved_at ? 'text-success' : st.variant === 'destructive' ? 'text-destructive' : d.status === 'signed' ? 'text-primary' : 'text-muted-foreground'}`}>{d.approved_at ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}{st.label}</Badge>
              </div>
              <div className="mt-2 flex flex-wrap gap-1 border-t border-border/60 pt-2">
                <Button size="sm" variant="ghost" onClick={() => void openFile(d.signed_pdf_path || d.pdf_path)}>צפייה בקובץ</Button>
                {d.sign_token && d.status !== 'signed' && <Button size="sm" variant="ghost" onClick={() => { void navigator.clipboard.writeText(publicUrl(`/sign/${d.sign_token}`)); toast.success('קישור החתימה הועתק'); }}>העתקת קישור חתימה</Button>}
                {d.status === 'signed' && <Button size="sm" variant="ghost" className={d.approved_at ? '' : 'text-primary'} onClick={() => setReview(d)}>{d.approved_at ? 'פרטי אימות' : 'אימות ואישור'}</Button>}
                {canDeleteSentDocument(d) && <Button size="sm" variant="ghost" className="gap-1 text-destructive hover:text-destructive" aria-label={`מחיקת ${d.title} לצמיתות`} onClick={() => setDeleteDoc(d)}><Trash2 className="h-4 w-4" />מחיקה לצמיתות</Button>}
              </div>
            </li>;
          })}</ul>
        )}
      </div>

      <AlertDialog open={!!deleteDoc} onOpenChange={open => { if (!open && !deleting) setDeleteDoc(null); }}><AlertDialogContent dir="rtl"><AlertDialogHeader><AlertDialogTitle>מחיקת המסמך לצמיתות</AlertDialogTitle><AlertDialogDescription>„{deleteDoc?.title}” יימחק לצמיתות יחד עם קובץ המקור והקובץ החתום, אם קיימים. גם אם המסמך נחתם או אושר, לא ניתן יהיה לשחזר אותו.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter className="flex-row justify-between"><AlertDialogCancel className="mt-0" disabled={deleting}>ביטול</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={deleting} onClick={event => { event.preventDefault(); void confirmDelete(); }}>{deleting ? 'מוחק…' : 'מחיקה לצמיתות'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
      <ClosingRoomDialog lead={lead} open={templateOpen} onOpenChange={o => { setTemplateOpen(o); if (!o) { setTourPrefill(null); void refresh(); } }} defaultTemplate={docType && docType !== 'custom_pdf' ? docType : 'tour_agreement'} defaultListingId={tourPrefill?.listingId ?? null} defaultTourId={tourPrefill?.tourId ?? null} defaultTourDate={tourPrefill?.tourDate} defaultTerms={tourPrefill?.terms} />
      {review && <ReviewDialog doc={review} onClose={() => setReview(null)} onOpen={openFile} onApproved={() => { setReview(null); void refresh(); }} />}
    </section>
  );
}

function ReviewDialog({ doc, onClose, onOpen, onApproved }: { doc: Doc; onClose: () => void; onOpen: (p: string | null) => void; onApproved: () => void }) {
  const demo = usePublicWorkspace();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const f = doc.fields ?? {};
  const idNumber = (f.identity_number ?? f.signer_identity_number) as string | undefined;
  const checks = [
    { ok: doc.status === 'signed' && !!doc.signed_at, label: `המסמך נחתם ב${fmt(doc.signed_at)}` },
    { ok: !!doc.signed_pdf_path, label: 'קובץ חתום נשמר במערכת' },
    { ok: !!doc.signer_name, label: `שם החותם: ${doc.signer_name ?? 'לא נשמר'}` },
    ...(idNumber ? [{ ok: true, label: `תעודת זהות: ${idNumber}` }] : []),
  ];
  const approve = async () => {
    if (demo) { notifyDemoReadOnly(); return; }
    setBusy(true);
    const { error } = await supabase.rpc('approve_signed_document', { _id: doc.id, _note: note || undefined });
    setBusy(false);
    if (error) { toast.error(error.message.includes('not_signed') ? 'אפשר לאשר רק מסמך שנחתם' : 'האישור נכשל'); return; }
    toast.success('המסמך אושר'); onApproved();
  };
  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent dir="rtl" className="max-w-lg">
        <DialogHeader><DialogTitle>אימות חתימה</DialogTitle><DialogDescription>{doc.title}</DialogDescription></DialogHeader>
        <ul className="space-y-2">{checks.map(c => <li key={c.label} className="flex items-center gap-2"><CheckCircle2 className={`h-4 w-4 ${c.ok ? 'text-success' : 'text-destructive'}`} />{c.label}</li>)}</ul>
        <Button variant="outline" onClick={() => onOpen(doc.signed_pdf_path)}>פתיחת הקובץ החתום לבדיקה</Button>
        {doc.approved_at ? <p className="text-sm text-muted-foreground">אושר ב{fmt(doc.approved_at)}{doc.approval_note ? ` · ${doc.approval_note}` : ''}</p> : <>
          <Textarea value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="הערה לאישור (לא חובה)" aria-label="הערה לאישור" />
          <div className="flex justify-between gap-2"><Button variant="outline" onClick={onClose}>ביטול</Button><Button disabled={busy || !checks.every(c => c.ok)} onClick={() => void approve()}>אישור המסמך</Button></div>
        </>}
      </DialogContent>
    </Dialog>
  );
}
