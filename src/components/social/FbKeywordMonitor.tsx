import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { FbMonitorGroupsPicker } from './FbMonitorGroupsPicker';
import { Trash2, Copy, ExternalLink } from 'lucide-react';

const split = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
const ACTION_LABEL: Record<string, string> = { messenger: 'הודעה פרטית במסנג׳ר', public_reply: 'תגובה ציבורית מועילה', skip: 'לא לפנות' };
const STATUS_LABEL: Record<string, string> = { new: 'חדש', sent: 'נשלח', dismissed: 'נדחה', failed: 'נכשל' };

/** Keyword/parameter monitoring of Facebook comments with Messenger-first outreach by Rita. */
export function FbKeywordMonitor() {
  const ws = useActiveWorkspaceOwnerId();
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: '', keywords: '', exclude: '', cities: '', deal: 'sale', min: '', max: '' });

  const rules = useQuery({
    queryKey: ['fb_monitor_rules', ws], enabled: !!ws,
    queryFn: async () => {
      const { data, error } = await supabase.from('fb_monitor_rules').select('*').eq('workspace_owner_id', ws!).order('created_at');
      if (error) throw error; return data;
    },
  });
  const matches = useQuery({
    queryKey: ['fb_monitor_matches', ws], enabled: !!ws,
    queryFn: async () => {
      const { data, error } = await supabase.from('fb_monitor_matches').select('*').eq('workspace_owner_id', ws!)
        .order('created_at', { ascending: false }).limit(50);
      if (error) throw error; return data;
    },
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['fb_monitor_rules', ws] }); qc.invalidateQueries({ queryKey: ['fb_monitor_matches', ws] }); };

  const add = useMutation({
    mutationFn: async () => {
      const keywords = split(form.keywords);
      if (!keywords.length) throw new Error('יש להזין לפחות מילת מפתח אחת');
      const { error } = await supabase.from('fb_monitor_rules').insert({
        workspace_owner_id: ws!, name: form.name.trim(), keywords, exclude_keywords: split(form.exclude),
        cities: split(form.cities), deal_type: form.deal,
        budget_min: form.min ? Number(form.min) : null, budget_max: form.max ? Number(form.max) : null,
      });
      if (error) throw error;
    },
    onSuccess: () => { setForm({ name: '', keywords: '', exclude: '', cities: '', deal: 'sale', min: '', max: '' }); refresh(); toast.success('הכלל נשמר'); },
    onError: (e: Error) => toast.error(e.message),
  });
  const update = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Record<string, unknown> }) => {
      const { error } = await supabase.from('fb_monitor_rules').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: refresh, onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from('fb_monitor_rules').delete().eq('id', id); if (error) throw error; },
    onSuccess: refresh, onError: (e: Error) => toast.error(e.message),
  });
  const setMatch = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from('fb_monitor_matches').update({ status }).eq('id', id); if (error) throw error;
    },
    onSuccess: refresh, onError: (e: Error) => toast.error(e.message),
  });

  const cloud = useQuery({
    queryKey: ['fb-cloud-session-status', ws],
    enabled: !!ws,
    queryFn: async () => {
      const { data } = await supabase.from('fb_cloud_sessions').select('status').eq('workspace_owner_id', ws!).order('updated_at', { ascending: false }).limit(1).maybeSingle();
      return (data?.status as string | undefined) ?? null;
    },
  });
  if (!ws) return null;
  return (
    <Card dir="rtl">
      <CardHeader><div className="flex items-center justify-between gap-2"><CardTitle className="text-lg">ניטור פוסטים ותגובות לפי מילות מפתח</CardTitle>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${cloud.data === 'active' ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground'}`}>{cloud.data === 'active' ? 'דפדפן ענן מחובר' : cloud.data === 'connecting' ? 'דפדפן ענן מתחבר…' : 'דפדפן ענן לא מחובר'}</span></div>
        <p className="text-sm text-muted-foreground">הניטור רץ דרך דפדפן הענן בקבוצות המחוברות. ריטה ממליצה על פנייה פרטית קצרה במסנג׳ר, תגובה ציבורית רק כשהיא מועילה ומותרת.</p>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-2 sm:grid-cols-2">
          <Input placeholder="שם הכלל (למשל: קונים בתל אביב)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input placeholder="מילות מפתח, מופרדות בפסיק (מחפש דירה, לקנות)" value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} />
          <Input placeholder="ערים / אזורים, מופרדים בפסיק" value={form.cities} onChange={(e) => setForm({ ...form, cities: e.target.value })} />
          <Input placeholder="מילים לסינון החוצה, מופרדות בפסיק" value={form.exclude} onChange={(e) => setForm({ ...form, exclude: e.target.value })} />
          <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={form.deal} onChange={(e) => setForm({ ...form, deal: e.target.value })}>
            <option value="sale">קנייה</option><option value="rent">שכירות</option><option value="any">הכל</option>
          </select>
          <div className="grid grid-cols-2 gap-2">
            <Input inputMode="numeric" placeholder="תקציב מ-₪" value={form.min} onChange={(e) => setForm({ ...form, min: e.target.value.replace(/\D/g, '') })} />
            <Input inputMode="numeric" placeholder="תקציב עד ₪" value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value.replace(/\D/g, '') })} />
          </div>
        </div>
        <Button onClick={() => add.mutate()} disabled={add.isPending}>הוספת כלל ניטור</Button>

        <div className="space-y-3">
          {(rules.data ?? []).map((r) => (
            <div key={r.id} className="rounded-lg border border-border p-3 space-y-2">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <div className="min-w-0"><p className="font-semibold truncate">{r.name || r.keywords.join(', ')}</p>
                  <p className="text-xs text-muted-foreground truncate">{r.keywords.join(', ')}{r.cities.length ? ` · ${r.cities.join(', ')}` : ''}</p></div>
                <div className="flex items-center gap-2 shrink-0">
                  <Switch checked={r.enabled} onCheckedChange={(v) => update.mutate({ id: r.id, patch: { enabled: v } })} aria-label="פעיל" />
                  <Button size="icon" variant="ghost" onClick={() => remove.mutate(r.id)} aria-label="מחיקת כלל"><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
              <FbMonitorGroupsPicker ruleId={r.id} scope={r.group_scope as 'connected' | 'append' | 'replace'} extraIds={r.extra_group_ids ?? []} onSaved={refresh} />
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2"><Switch checked={r.allow_public_reply} onCheckedChange={(v) => update.mutate({ id: r.id, patch: { allow_public_reply: v } })} />לאפשר תגובה ציבורית מועילה</label>
                <label className="flex items-center gap-2">הצעת וואטסאפ אחרי
                  <Input className="h-8 w-16" type="number" min={1} max={20} defaultValue={r.whatsapp_after_turns}
                    onBlur={(e) => { const n = Math.min(20, Math.max(1, Number(e.target.value) || 3)); if (n !== r.whatsapp_after_turns) update.mutate({ id: r.id, patch: { whatsapp_after_turns: n } }); }} />הודעות</label>
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <h3 className="font-semibold">התאמות אחרונות</h3>
          {(matches.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">עדיין אין התאמות.</p>}
          {(matches.data ?? []).map((m) => (
            <div key={m.id} className="rounded-lg border border-border p-3 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">{m.author_name || 'משתמש פייסבוק'}</span>
                <Badge variant="secondary">{ACTION_LABEL[m.recommended_action] ?? m.recommended_action}</Badge>
                <Badge variant="outline">{STATUS_LABEL[m.status] ?? m.status}</Badge>
                {m.permalink && <a href={m.permalink} target="_blank" rel="noopener noreferrer" className="text-muted-foreground" aria-label="פתיחה בפייסבוק"><ExternalLink className="h-4 w-4" /></a>}
              </div>
              <p className="text-sm whitespace-pre-wrap">{m.content}</p>
              {m.draft_message && <div className="rounded-md bg-muted p-2 text-sm grid grid-cols-[minmax(0,1fr)_auto] gap-2 items-start">
                <span className="min-w-0">{m.draft_message}</span>
                <Button size="icon" variant="ghost" className="shrink-0" aria-label="העתקה" onClick={() => { navigator.clipboard.writeText(m.draft_message!); toast.success('הועתק'); }}><Copy className="h-4 w-4" /></Button>
              </div>}
              {m.status === 'new' && <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setMatch.mutate({ id: m.id, status: 'sent' })}>סימון כנשלח</Button>
                <Button size="sm" variant="ghost" onClick={() => setMatch.mutate({ id: m.id, status: 'dismissed' })}>דחייה</Button>
              </div>}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
