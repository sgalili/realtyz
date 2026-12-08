import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { enqueueExtensionPosts } from '@/lib/extensionGroupBridge';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { ensureMandatoryComment } from '@/lib/mandatoryComment';
import { loadFbTestMode, clampToTestTarget } from '@/lib/fbTestMode';
import { Users, Send, Loader2, CheckCircle2, XCircle, Search, Eye, MessageCircle, Share2, Sparkles, CalendarClock, Megaphone } from 'lucide-react';
import { FacebookGroupAvatar } from './FacebookGroupAvatar';
import { useFbGroupMeta, groupKeyFrom } from '@/hooks/useFbGroupMeta';

type Group = {
  group_id: string;
  group_name: string;
  group_url: string | null;
};

type Metrics = { posts: number; published: number; views: number; comments: number; shares: number };
const ZERO: Metrics = { posts: 0, published: 0, views: 0, comments: 0, shares: 0 };

type Result = { ok: boolean; reason?: string };

/**
 * FacebookGroupBulkPostCard — write one property post (text + image + link)
 * and broadcast it to every selected Facebook group through the official
 * TORAFF browser extension (local rzPostQueue, never Meta Graph), optionally generating a unique
 * AI variation per group so Facebook's duplicate filters stay quiet.
 */
export const FacebookGroupBulkPostCard = () => {
  const workspaceOwnerId = useActiveWorkspaceOwnerId();
  const groupMeta = useFbGroupMeta();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [aiVariation, setAiVariation] = useState(true);
  const [sending, setSending] = useState(false);
  const [scheduleAt, setScheduleAt] = useState('');
  const [scheduling, setScheduling] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, Result>>({});

  const { data: groups, isLoading } = useQuery({
    queryKey: ['custom-user-groups', 'facebook', workspaceOwnerId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('custom_user_groups')
        .select('id, group_name, group_url')
        .eq('platform', 'facebook')
        .eq('workspace_owner_id', workspaceOwnerId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []).map((r: any) => ({
        group_id: String(r.id),
        group_name: String(r.group_name || r.group_url || 'קבוצה'),
        group_url: r.group_url ?? null,
      })) as Group[];
    },
  });

  // Per-group historical counters: publication attempts from the activity
  // queue plus aggregated engagement from every campaign log tagged with the
  // group id.
  const { data: metrics } = useQuery({
    queryKey: ['fb-group-metrics', workspaceOwnerId],
    enabled: !!workspaceOwnerId,
    refetchInterval: 60_000,
    queryFn: async () => {
      const out: Record<string, Metrics> = {};
      const bump = (id: string) => (out[id] ??= { ...ZERO });

      const [queueRes, logsRes] = await Promise.all([
        (supabase as any)
          .from('campaign_activity_queue')
          .select('target_ref, status, publication_status')
          .eq('workspace_owner_id', workspaceOwnerId)
          .not('target_ref', 'is', null)
          .limit(5000),
        (supabase as any)
          .from('campaign_logs')
          .select('group_ids, view_count, comment_count, share_count')
          .eq('workspace_owner_id', workspaceOwnerId)
          .limit(5000),
      ]);

      for (const r of (queueRes?.data ?? []) as any[]) {
        const m = bump(String(r.target_ref));
        m.posts += 1;
        const ok = String(r.publication_status ?? '') === 'published' || String(r.status ?? '') === 'completed';
        if (ok) m.published += 1;
      }
      for (const r of (logsRes?.data ?? []) as any[]) {
        const ids = Array.isArray(r.group_ids) ? r.group_ids : [];
        for (const raw of ids) {
          const m = bump(String(raw));
          m.views += Number(r.view_count ?? 0) || 0;
          m.comments += Number(r.comment_count ?? 0) || 0;
          m.shares += Number(r.share_count ?? 0) || 0;
        }
      }
      return out;
    },
  });

  const filtered = useMemo(() => {
    const q = query.trim();
    const list = groups ?? [];
    return q ? list.filter((g) => (g.group_name ?? '').includes(q)) : list;
  }, [groups, query]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      const test = loadFbTestMode(workspaceOwnerId);
      if (test.enabled) {
        const allowed = clampToTestTarget(Array.from(next), test);
        if (allowed.length !== next.size) toast.info('מצב בדיקה פעיל: ניתן לבחור רק את קבוצת הבדיקה');
        return new Set(allowed);
      }
      return next;
    });

  /** Ask the AI for a fresh phrasing of the body for one group. */
  const variationFor = async (group: Group, seed: number): Promise<string> => {
    try {
      const { data, error } = await (supabase as any).functions.invoke('spin-group-post', {
        body: { body: message.trim(), group_name: group.group_name, group_url: group.group_url, seed },
      });
      if (error) throw error;
      const draft = String((data as any)?.draft ?? '').trim();
      return draft || message.trim();
    } catch {
      return message.trim();
    }
  };

  /**
   * Queue the post for fully server-side publishing. Each selected group gets
   * its own campaign_activity_queue row (with its own AI variation) which the
   * cron-driven process-activity-queue function publishes at the due time —
   * no browser needs to stay open.
   */
  const schedule = async () => {
    if (!message.trim()) {
      toast.error('יש לכתוב תוכן לקמפיין');
      return;
    }
    if (selected.size === 0) {
      toast.error('יש לבחור לפחות קבוצה אחת');
      return;
    }
    const when = scheduleAt ? new Date(scheduleAt) : null;
    if (!when || Number.isNaN(when.getTime())) {
      toast.error('יש לבחור תאריך ושעה לפרסום');
      return;
    }
    if (!workspaceOwnerId) {
      toast.error('לא נמצא מרחב עבודה פעיל');
      return;
    }
    setScheduling(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const createdBy = auth?.user?.id;
      if (!createdBy) throw new Error('נדרשת התחברות מחדש');

      const ids = Array.from(selected);
      const rows: any[] = [];
      for (let i = 0; i < ids.length; i++) {
        const group = (groups ?? []).find((g) => g.group_id === ids[i]);
        setProgress(`${i + 1}/${ids.length} · ${group?.group_name ?? ''}`);
        const text = aiVariation && group ? await variationFor(group, i + 1) : message.trim();
        rows.push({
          workspace_owner_id: workspaceOwnerId,
          created_by: createdBy,
          activity_type: 'fb_group_post',
          runner: 'cloud',
          target_ref: ids[i],
          target_label: group?.group_name ?? null,
          scheduled_for: when.toISOString(),
          status: 'pending',
          publication_status: 'pending_time_bank',
          variation_index: 0,
          variations: [{ body: text }],
          payload: {
            body: text,
            link: link.trim() || null,
            image_url: imageUrl.trim() || null,
            first_comment: ensureMandatoryComment(link.trim() || null),
            group_url: group?.group_url ?? null,
            ai_variation: aiVariation,
          },
        });
      }
      const { error } = await (supabase as any).from('campaign_activity_queue').insert(rows);
      if (error) throw error;
      toast.success(`תוזמנו ${rows.length} קמפיינים לקבוצות`, {
        description: when.toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }),
      });
      setSelected(new Set());
      setScheduleAt('');
    } catch (e: any) {
      toast.error('התזמון נכשל', { description: e?.message });
    } finally {
      setProgress(null);
      setScheduling(false);
    }
  };

  // Group posts never touch Meta's Graph API: they are written to the local
  // rzPostQueue and executed by the TORAFF browser extension from the
  // broker's own Facebook session.
  const publish = async () => {
    if (!message.trim()) {
      toast.error('יש לכתוב תוכן לקמפיין');
      return;
    }
    if (selected.size === 0) {
      toast.error('יש לבחור לפחות קבוצה אחת');
      return;
    }
    setSending(true);
    setResults({});
    const ids = Array.from(selected);
    const texts: Record<string, string> = {};
    const targets: { group_id: string; group_name?: string; group_url?: string | null }[] = [];
    for (let i = 0; i < ids.length; i++) {
      const groupId = ids[i];
      const group = (groups ?? []).find((g) => g.group_id === groupId);
      setProgress(`${i + 1}/${ids.length} · ${group?.group_name ?? ''}`);
      try {
        texts[groupId] = aiVariation && group ? await variationFor(group, i + 1) : message.trim();
      } catch {
        texts[groupId] = message.trim();
      }
      targets.push({ group_id: groupId, group_name: group?.group_name ?? undefined, group_url: group?.group_url ?? null });
    }
    const queued = enqueueExtensionPosts({
      workspaceOwnerId: workspaceOwnerId!,
      text: message.trim(),
      texts,
      groups: targets,
      images: imageUrl.trim() ? [imageUrl.trim()] : [],
      link: link.trim() || null,
      firstComment: link.trim() || null,
    });
    const next: Record<string, { ok: boolean; reason?: string }> = {};
    for (const id of ids) next[id] = queued > 0 ? { ok: true } : { ok: false, reason: 'לא ניתן היה להוסיף לתור הפרסום' };
    setResults(next);
    setSending(false);
    setProgress(null);
    if (queued > 0) {
      toast.success(`${queued} קמפיינים נוספו לתור הפרסום`, {
        description: 'ההתקדמות תתעדכן לאחר אישור הפרסום בפייסבוק.',
      });
    } else {
      toast.error('לא נוספו קמפיינים לתור הפרסום');
    }
  };

  return (
    <Card className="border-emerald-200" dir="rtl">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Users className="h-4 w-4 text-emerald-600" />
          פרסום מרוכז לקבוצות פייסבוק
        </CardTitle>
        <CardDescription className="text-xs">
          כתיבת קמפיין אחד (טקסט, תמונה וקישור לנכס) ושליחתו בו-זמנית לכל הקבוצות שנבחרו
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label className="text-xs">תוכן הקמפיין</Label>
          <Textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={5}
            placeholder="דירת 4 חדרים מרווחת בהרצליה..."
            className="text-sm"
          />
        </div>

        <label className="flex items-center gap-2 rounded-lg border border-emerald-100 bg-emerald-50/50 px-2.5 py-2 cursor-pointer dark:bg-emerald-950/10">
          <Checkbox checked={aiVariation} onCheckedChange={(v) => setAiVariation(v === true)} />
          <span className="text-xs font-semibold">שינוי טקסט לקבוצות</span>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label className="text-xs">קישור לנכס</Label>
            <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://toraff.co.il/..." className="text-sm" dir="ltr" />
          </div>
          <div className="space-y-2">
            <Label className="text-xs">כתובת תמונה</Label>
            <Input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://..." className="text-sm" dir="ltr" />
          </div>
        </div>
        {link.trim() && imageUrl.trim() && (
          <p className="text-[11px] text-amber-700">
            כשקיים קישור, פייסבוק מציג את תצוגת הקישור ולא את התמונה שהועלתה.
          </p>
        )}

        <Separator />

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="חיפוש קבוצה"
              className="h-8 pr-7 text-xs"
            />
          </div>
          <Button variant="outline" size="sm" onClick={() => setSelected(new Set(filtered.map((g) => g.group_id)))}>
            בחר הכל
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
            נקה
          </Button>
        </div>

        {isLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> טוען קבוצות...
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            לא נמצאו קבוצות מיובאות. יש לחבר פרופיל פייסבוק אישי ולייבא קבוצות.
          </p>
        ) : (
          <div className="max-h-72 overflow-y-auto space-y-1.5">
            {filtered.map((g) => {
              const res = results[g.group_id];
              const m = metrics?.[g.group_id] ?? ZERO;
              return (
                <label
                  key={g.group_id}
                  className="flex items-start gap-2 rounded-lg border border-emerald-100 bg-white/70 px-2.5 py-2 cursor-pointer dark:bg-background/40"
                >
                  <Checkbox
                    checked={selected.has(g.group_id)}
                    onCheckedChange={() => toggle(g.group_id)}
                    className="mt-0.5"
                  />
                  <FacebookGroupAvatar src={(groupMeta[g.group_id] ?? groupMeta[groupKeyFrom(g.group_url ?? g.group_id)])?.icon} className="mt-0.5 h-7 w-7" iconClassName="h-3.5 w-3.5" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">{g.group_name}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground" dir="rtl">
                      <span>קמפיינים: <span className="font-semibold text-foreground" dir="ltr">{m.posts}</span></span>
                      <span>אושרו: <span className="font-semibold text-emerald-600" dir="ltr">{m.published}</span></span>
                      <span className="inline-flex items-center gap-0.5"><Eye className="h-3 w-3" /><span dir="ltr">{m.views}</span></span>
                      <span className="inline-flex items-center gap-0.5"><MessageCircle className="h-3 w-3" /><span dir="ltr">{m.comments}</span></span>
                      <span className="inline-flex items-center gap-0.5"><Share2 className="h-3 w-3" /><span dir="ltr">{m.shares}</span></span>
                    </span>
                  </span>
                  {m.published > 0 && (
                    <Badge variant="outline" className="text-[9px] border-emerald-300 text-emerald-700">היסטוריה</Badge>
                  )}
                  {res?.ok && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                  {res && !res.ok && <XCircle className="h-4 w-4 text-red-500" />}
                </label>
              );
            })}
          </div>
        )}

        {Object.values(results).some((r) => !r.ok) && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 space-y-1">
            {Object.entries(results)
              .filter(([, r]) => !r.ok)
              .map(([id, r]) => (
                <p key={id} className="text-[11px] text-red-700">
                  {groups?.find((g) => g.group_id === id)?.group_name ?? id}: {r.reason ?? 'פרסום נכשל'}
                </p>
              ))}
          </div>
        )}

        <Separator />

        <div className="space-y-2">
          <Label className="text-xs flex items-center gap-1">
            <CalendarClock className="h-3.5 w-3.5 text-emerald-600" />
            תזמון פרסום אוטומטי
          </Label>
          <Input
            type="datetime-local"
            value={scheduleAt}
            onChange={(e) => setScheduleAt(e.target.value)}
            className="text-sm"
            dir="ltr"
          />
          <p className="text-[11px] text-muted-foreground">
            הפרסום מתבצע בשרת בזמן שנקבע, גם כשהמחשב סגור.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-muted-foreground">
            {progress ? `מעבד ${progress}` : `${selected.size} קבוצות נבחרו`}
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={schedule}
              disabled={scheduling || sending || !scheduleAt}
              className="gap-1"
            >
              {scheduling ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />}
              תזמן פרסום
            </Button>
            <Button size="sm" onClick={publish} disabled={sending || scheduling} className="gap-1">
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Megaphone className="h-4 w-4" />}
              פרסום לקבוצות
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default FacebookGroupBulkPostCard;
