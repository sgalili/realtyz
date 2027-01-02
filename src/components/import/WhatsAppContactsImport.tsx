import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { supabase } from '@/integrations/supabase/client';
import { usePersonalWhatsAppSetup } from '@/components/profile/PersonalWhatsAppSubscriptionCard';
import { getPersonalWaContacts } from '@/lib/personalWhatsAppCampaign.functions';
import { PERSONAL_WA_CONNECT_URL } from '@/lib/personalWaNudgePolicy';
import { useNavigate } from '@/lib/router-compat';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';

const GREEN = 'hsl(var(--success))';

/** "972501234567@c.us" → "0501234567" for the list, "972501234567" for the client card. */
const localPhone = (id: string) => { const d = id.split('@')[0] ?? ''; return d.startsWith('972') ? `0${d.slice(3)}` : d; };
const prettyPhone = (id: string) => { const p = localPhone(id); return p.length === 10 ? `${p.slice(0, 3)}-${p.slice(3)}` : p; };

/**
 * Contacts from the broker's own WhatsApp: not connected → one button that connects it;
 * connected → the whole contact list with search and multi select, imported as new clients.
 */
export function WhatsAppContactsImport({ plural }: { plural: string }) {
  const { user } = useAuth();
  const owner = useActiveWorkspaceOwnerId() ?? user?.id ?? null;
  const setup = usePersonalWhatsAppSetup();
  const connected = setup.data?.stage === 'connected';
  const readContacts = useServerFn(getPersonalWaContacts);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const contacts = useQuery({
    queryKey: ['import-personal-wa-contacts', user?.id],
    enabled: connected && !!user?.id,
    staleTime: 60_000,
    refetchInterval: query => (query.state.data?.length ? false : 10_000),
    queryFn: async () => (await readContacts({ data: { workspace: user!.id } }))
      .filter(c => c.id.endsWith('@c.us') && !c.archived)
      .sort((a, b) => a.name.localeCompare(b.name, 'he')),
  });

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const digits = term.replace(/\D/g, '');
    return (contacts.data ?? []).filter(c => !term || c.name.toLowerCase().includes(term) || (digits.length > 1 && localPhone(c.id).includes(digits)));
  }, [contacts.data, q]);

  if (setup.isLoading) return <p className="flex items-center justify-center gap-2 py-3 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />בודק חיבור…</p>;

  if (!connected) return (
    <div className="space-y-2">
      <p className="text-[13px] leading-5 text-muted-foreground">כדי לבחור אנשי קשר צריך לחבר את הוואטסאפ האישי שלך.</p>
      <Button type="button" size="lg" className="h-11 w-full gap-2 text-base font-semibold" style={{ backgroundColor: GREEN, color: '#fff' }} onClick={() => navigate(PERSONAL_WA_CONNECT_URL)}>
        <WhatsAppIcon className="h-5 w-5" />חיבור הוואטסאפ האישי
      </Button>
    </div>
  );

  const allShown = rows.length > 0 && rows.every(r => picked.has(r.id));
  const toggle = (id: string) => setPicked(cur => { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  const importPicked = async () => {
    if (!owner || picked.size === 0) return;
    setSaving(true);
    try {
      const chosen = (contacts.data ?? []).filter(c => picked.has(c.id));
      const phones = chosen.map(c => c.id.split('@')[0] ?? '').filter(Boolean);
      // Contacts already in the workspace stay as they are: only new phone numbers become clients.
      const { data: existing } = await supabase.from('leads').select('phone_number').eq('workspace_owner_id', owner).in('phone_number', phones);
      const known = new Set((existing ?? []).map(r => r.phone_number));
      const payload = chosen.filter(c => !known.has(c.id.split('@')[0] ?? '')).map(c => ({
        full_name: c.name && c.name !== c.id ? c.name : localPhone(c.id),
        phone_number: c.id.split('@')[0],
        profile_picture_url: c.photo ?? null,
        deal_type: 'sale', lead_stage: 'new', status: 'new',
        assigned_to: owner, workspace_owner_id: owner,
        interest_tag: 'דירה למכירה',
      }));
      if (payload.length) {
        const { error } = await (supabase.from('leads') as any).insert(payload);
        if (error) throw error;
      }
      toast.success(payload.length ? `נוספו ${payload.length} ${plural}` : 'כל אנשי הקשר שנבחרו כבר קיימים', known.size && payload.length ? { description: `${known.size} כבר היו ברשימה` } : undefined);
      setPicked(new Set());
      void queryClient.invalidateQueries({ queryKey: ['leads'] });
      void queryClient.invalidateQueries({ queryKey: ['sidebar-counts'] });
    } catch (e) {
      toast.error('היבוא לא הושלם', { description: e instanceof Error ? e.message : undefined });
    } finally { setSaving(false); }
  };

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input dir="rtl" value={q} onChange={e => setQ(e.target.value)} placeholder="חיפוש שם או טלפון" aria-label="חיפוש אנשי קשר" className="h-10 pr-9 text-[15px]" />
      </div>
      {contacts.isLoading || (!contacts.data?.length && contacts.isFetching)
        ? <p className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />טוען את אנשי הקשר…</p>
        : !contacts.data?.length
          ? <p className="py-3 text-center text-sm text-muted-foreground">אנשי הקשר עדיין נטענים מהוואטסאפ, זה לוקח כמה רגעים.</p>
          : <>
              <label className="flex items-center gap-2 px-1 text-sm font-medium">
                <Checkbox checked={allShown} onCheckedChange={() => setPicked(cur => { const next = new Set(cur); rows.forEach(r => allShown ? next.delete(r.id) : next.add(r.id)); return next; })} />
                בחירת כולם ({rows.length})
              </label>
              <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border" aria-label="אנשי קשר מהוואטסאפ">
                {rows.map(c => (
                  <li key={c.id}>
                    <label className="flex cursor-pointer items-center gap-2.5 px-2.5 py-2 hover:bg-muted/50">
                      <Checkbox checked={picked.has(c.id)} onCheckedChange={() => toggle(c.id)} />
                      {c.photo ? <img src={c.photo} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" loading="lazy" /> : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">{(c.name || '?').slice(0, 1)}</span>}
                      <span className="min-w-0 flex-1 truncate text-[15px]">{c.name !== c.id ? c.name : prettyPhone(c.id)}</span>
                      <span dir="ltr" className="shrink-0 text-xs tabular-nums text-muted-foreground">{prettyPhone(c.id)}</span>
                    </label>
                  </li>
                ))}
                {rows.length === 0 && <li className="py-3 text-center text-sm text-muted-foreground">לא נמצאו אנשי קשר</li>}
              </ul>
            </>}
      {picked.size > 0 && (
        <Button type="button" size="lg" disabled={saving} className="h-11 w-full gap-2 text-base font-semibold" style={{ backgroundColor: GREEN, color: '#fff' }} onClick={() => void importPicked()}>
          {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : null}הוספת {picked.size} {plural}
        </Button>
      )}
    </div>
  );
}
