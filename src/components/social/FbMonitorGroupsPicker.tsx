import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { GroupDiscoveryDialog } from './GroupDiscoveryDialog';
import { FacebookGroupAvatar } from './FacebookGroupAvatar';
import { cleanGroupName } from '@/lib/fbGroupText';

type Scope = 'connected' | 'append' | 'replace';
interface Props { ruleId: string; scope: Scope; extraIds: string[]; onSaved: () => void }

/** Compact groups line for a monitoring rule with a "+" picker (append or replace). */
export function FbMonitorGroupsPicker({ ruleId, scope, extraIds, onSaved }: Props) {
  const ws = useActiveWorkspaceOwnerId();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [discover, setDiscover] = useState(false);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set(extraIds));
  const [mode, setMode] = useState<'append' | 'replace'>(scope === 'replace' ? 'replace' : 'append');
  const [saving, setSaving] = useState(false);

  const groups = useQuery({
    queryKey: ['fb_monitor_groups', ws], enabled: !!ws,
    queryFn: async () => {
      const { data, error } = await supabase.from('fb_user_groups')
        .select('group_id, group_name, group_icon, member_count, is_selected, is_blocked')
        .eq('workspace_owner_id', ws!).eq('is_blocked', false).order('member_count', { ascending: false, nullsFirst: false }).limit(1000);
      if (error) throw error; return data ?? [];
    },
  });
  const connected = (groups.data ?? []).filter((g) => g.is_selected);
  const candidates = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (groups.data ?? []).filter((g) => !g.is_selected)
      .filter((g) => !words.length || words.some((w) => (g.group_name ?? '').toLowerCase().includes(w)));
  }, [groups.data, q]);

  const extrasCount = extraIds.length;
  const summary = scope === 'replace' && extrasCount ? `${extrasCount} קבוצות נבחרות`
    : scope === 'append' && extrasCount ? `${connected.length} מחוברות + ${extrasCount} נוספות`
    : `${connected.length} קבוצות מחוברות`;

  const save = async (nextScope: Scope, ids: string[]) => {
    setSaving(true);
    const { error } = await supabase.from('fb_monitor_rules')
      .update({ group_scope: nextScope, extra_group_ids: ids, updated_at: new Date().toISOString() }).eq('id', ruleId);
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    onSaved(); setOpen(false);
  };

  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">קבוצות:</span>
      <span>{summary}</span>
      <Button size="icon" variant="outline" className="h-7 w-7 rounded-full" aria-label="הוספת קבוצות"
        onClick={() => { setPicked(new Set(extraIds)); setMode(scope === 'replace' ? 'replace' : 'append'); setOpen(true); }}>
        <Plus className="h-4 w-4" />
      </Button>
      {scope !== 'connected' && (
        <button type="button" className="text-xs text-muted-foreground underline" onClick={() => save('connected', [])}>חזרה למחוברות</button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader><DialogTitle>קבוצות לניטור</DialogTitle></DialogHeader>
          <div className="relative">
            <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pr-9" placeholder="חיפוש לפי מילות מפתח" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="max-h-64 overflow-y-auto space-y-1">
            {candidates.length === 0 && <p className="py-3 text-center text-muted-foreground">לא נמצאו קבוצות נוספות</p>}
            {candidates.map((g) => (
              <label key={g.group_id} className="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-muted cursor-pointer">
                <Checkbox checked={picked.has(g.group_id)} onCheckedChange={(v) => setPicked((prev) => {
                  const n = new Set(prev); if (v) n.add(g.group_id); else n.delete(g.group_id); return n;
                })} />
                <FacebookGroupAvatar src={g.group_icon} className="h-7 w-7" iconClassName="h-3.5 w-3.5" />
                <span className="min-w-0 flex-1 truncate">{cleanGroupName(g.group_name) || g.group_id}</span>
                {g.member_count ? <span className="shrink-0 text-xs text-muted-foreground">{g.member_count.toLocaleString('he-IL')}</span> : null}
              </label>
            ))}
          </div>
          <button type="button" className="text-start text-primary underline" onClick={() => setDiscover(true)}>חיפוש קבוצות חדשות בפייסבוק</button>
          <div className="grid grid-cols-2 gap-2 rounded-lg border border-border p-1">
            {(['append', 'replace'] as const).map((m) => (
              <Button key={m} size="sm" variant={mode === m ? 'default' : 'ghost'} onClick={() => setMode(m)}>
                {m === 'append' ? 'להוסיף למחוברות' : 'במקום המחוברות'}
              </Button>
            ))}
          </div>
          <div className="flex justify-between gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>ביטול</Button>
            <Button disabled={saving || picked.size === 0} onClick={() => save(mode, [...picked])}>שמירה ({picked.size})</Button>
          </div>
        </DialogContent>
      </Dialog>
      <GroupDiscoveryDialog open={discover} onOpenChange={setDiscover}
        knownIds={new Set((groups.data ?? []).map((g) => g.group_id))}
        onJoined={() => qc.invalidateQueries({ queryKey: ['fb_monitor_groups', ws] })} />
    </div>
  );
}
