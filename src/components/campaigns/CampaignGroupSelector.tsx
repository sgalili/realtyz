import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { shortenName } from "@/lib/shortenName";
import { openExternal } from "@/lib/openExternal";
import { fbGroupId, fbGroupUrl } from "@/lib/fbGroupUrl";
import { Check, Loader2, Plus, ExternalLink, ChevronDown, List, Search, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useActiveWorkspaceOwnerId } from "@/hooks/useWorkspace";
import { useMetaPageBinding } from "@/hooks/useMetaPageBinding";
import { fetchGroupsViaCloud } from '@/lib/cloudGroupDiscovery';
import { GroupDiscoveryDialog } from '@/components/social/GroupDiscoveryDialog';
import { FacebookGroupAvatar } from '@/components/social/FacebookGroupAvatar';
import { callMetaPageConnect } from '@/lib/facebookPageConnect';
import { buildFacebookGroupInventory, type GroupInventoryRow, type InventoryGroup } from '@/lib/facebookGroupInventory';

export type FacebookGroup = InventoryGroup;

/** Pull the numeric/slug group id out of a facebook.com/groups/... URL. */
const groupIdFromUrl = (url: string): string | null => fbGroupId(url);

type Props = {
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  className?: string;
};

/** Workspace cloud memberships across every authorized Page and personal identity. */
export const CampaignGroupSelector = ({ selectedIds, onChange, className }: Props) => {
  const workspaceOwnerId = useActiveWorkspaceOwnerId();
  const { data: pageBinding } = useMetaPageBinding();
  const [groups, setGroups] = useState<FacebookGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const scopeRef = useRef(workspaceOwnerId);
  scopeRef.current = workspaceOwnerId;
  const [manualName, setManualName] = useState("");
  const [manualUrl, setManualUrl] = useState("");
  const [addingManual, setAddingManual] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [discoveryOpen, setDiscoveryOpen] = useState(false);

  const fetchStoredGroups = async (): Promise<FacebookGroup[]> => {
    const scope = workspaceOwnerId;
    if (!scope) return [];
    const [bindingData, custom, latest] = await Promise.all([
      callMetaPageConnect<{ bindings: { id: string; name: string | null }[] }>({ action: 'bindings', owner_id: scope }),
      supabase.from('custom_user_groups').select('group_name,group_url').eq('platform', 'facebook').eq('workspace_owner_id', scope).order('created_at', { ascending: false }).limit(500),
      supabase.from('fb_group_fetch_jobs').select('status,error').eq('workspace_owner_id', scope).eq('query', '__members__').order('created_at', { ascending: false }).limit(1),
    ]);
    if (custom.error || latest.error) throw new Error('לא ניתן לקרוא את הקבוצות או את מצב הסריקה. נסו לרענן.');
    const rows: GroupInventoryRow[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase.from('fb_user_groups').select('group_id,group_name,group_icon,group_url,member_count,is_selected,page_id,is_blocked,pool_status').eq('workspace_owner_id', scope).order('id').range(offset, offset + 499);
      if (error) throw new Error('קריאת הקבוצות נכשלה. נסו לרענן.');
      rows.push(...(data ?? []));
      if (!data || data.length < 500) break;
    }
    const blocked = new Set(rows.filter(row => row.is_blocked).map(row => fbGroupId(row.group_url) || row.group_id.replace(/^(fb:|ext:|manual:)/, '')));
    rows.push(...(custom.data ?? []).flatMap(row => {
      const id = groupIdFromUrl(row.group_url);
      return id && !blocked.has(id) ? [{ group_id: id, group_name: row.group_name, group_url: row.group_url, page_id: null }] : [];
    }));
    const result = buildFacebookGroupInventory(rows, bindingData.bindings ?? []);
    if (scopeRef.current !== scope) return [];
    const scan = latest.data?.[0];
    if (scan?.status === 'failed') setLoadError(scan.error || 'סריקת הקבוצות נכשלה. נסו לרענן.');
    return result.groups;
  };

  const syncGroups = async () => {
    if (syncing || !workspaceOwnerId) return;
    setSyncing(true);
    setLoadError(null);
    try {
      await fetchGroupsViaCloud('', {
        syncMemberships: true,
        onProgress: () => { void fetchStoredGroups().then(setGroups); },
      });
      setGroups(await fetchStoredGroups());
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ייבוא הקבוצות נכשל';
      setLoadError(message);
      try { setGroups(await fetchStoredGroups()); } catch { /* keep current list */ }
      toast.error(message);
    } finally {
      setSyncing(false);
    }
  };

  const load = async () => {
    if (!workspaceOwnerId) return;
    setLoading(true);
    try {
      setGroups(await fetchStoredGroups());
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'קריאת הקבוצות נכשלה');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setGroups([]);
    setLoadError(null);
    void load();
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [workspaceOwnerId, pageBinding?.pageId]);

  const addManualGroup = async () => {
    const name = manualName.trim();
    const url = manualUrl.trim();
    const id = groupIdFromUrl(url);
    if (!name || !id) {
      toast.error("יש להזין שם קבוצה וקישור בפורמט https://www.facebook.com/groups/...");
      return;
    }
    setAddingManual(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const uid = workspaceOwnerId || auth?.user?.id;
      const { error } = await (supabase as any).from("custom_user_groups").insert({
        workspace_owner_id: uid,
        group_name: name,
        group_url: fbGroupUrl(url) ?? url,
        platform: "facebook",
      });
      if (error) throw error;
      setManualName("");
      setManualUrl("");
      setManualOpen(false);
      toast.success("הקבוצה נוספה");
      setGroups(await fetchStoredGroups());
    } catch (e: any) {
      toast.error(e?.message || "הוספת הקבוצה נכשלה");
    } finally {
      setAddingManual(false);
    }
  };

  const bare = (id: string) => fbGroupId(id.replace(/^(fb:|ext:|manual:)/, '')) ?? id;
  const selection = useMemo(() => Array.isArray(selectedIds)
    ? [...new Map(selectedIds.filter((id) => typeof id === 'string' && id.trim()).map((id) => [bare(id), id])).values()]
    : [], [selectedIds]);
  const selectedKeys = useMemo(() => new Set(selection.map(bare)), [selection]);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const isSelected = (g: FacebookGroup) => selectedKeys.has(bare(g.group_id));
  const commitSelection = (next: string[]) => {
    if (next.length === selectionRef.current.length && next.every((id, i) => id === selectionRef.current[i])) return;
    selectionRef.current = next;
    onChange(next);
  };
  const toggle = (id: string) => {
    if (loading || !id || !groups.some((g) => bare(g.group_id) === bare(id))) return;
    const current = selectionRef.current;
    const target = bare(id);
    commitSelection(current.some((x) => bare(x) === target)
      ? current.filter((x) => bare(x) !== target)
      : [...current, id]);
  };
  const allSelected = groups.length > 0 && groups.every(isSelected);
  const someSelected = groups.some(isSelected) && !allSelected;
  const toggleAll = () => {
    if (loading || !groups.length) return;
    const keys = new Set(selectionRef.current.map(bare));
    commitSelection(groups.every((g) => keys.has(bare(g.group_id)))
      ? [] : [...new Map(groups.map((g) => [bare(g.group_id), g.group_id])).values()]);
  };
  const selectedGroup = selection.length === 1 ? groups.find(isSelected) : undefined;

  return (
    <div className={cn("w-full min-w-0 max-w-full space-y-2", className)} dir="rtl">
      <div className="flex min-w-0 items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="shrink-0"
          aria-label="רענון קבוצות"
          title="רענון קבוצות"
          disabled={syncing || !workspaceOwnerId}
          onClick={() => void syncGroups()}
        >
          {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        </Button>

        <Popover open={selectorOpen} onOpenChange={setSelectorOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" aria-label="בחירת קבוצות" className="h-10 min-w-0 flex-1 justify-between gap-2 px-3 font-normal">
              <span className="flex min-w-0 flex-1 items-center gap-2 text-right">
                {selectedGroup && <FacebookGroupAvatar src={selectedGroup.group_icon} className="h-6 w-6" iconClassName="h-3 w-3" />}
                <span className="min-w-0 flex-1 truncate">
                  {selectedGroup ? shortenName(selectedGroup.group_name) : selection.length ? `${selection.length} קבוצות נבחרו` : 'בחירת קבוצות'}
                </span>
              </span>
              {(loading || syncing) ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" side="bottom" collisionPadding={12} className="w-[min(28rem,calc(100vw-2rem))] p-0" dir="rtl">
            <div className="flex items-center gap-1 border-b border-border p-2">
              <Button type="button" variant="ghost" size="icon" aria-label="חיפוש קבוצות" title="חיפוש קבוצות" onClick={() => setDiscoveryOpen(true)}>
                <Search className="h-4 w-4" />
              </Button>
              {groups.length > 0 && (
                <button
                  type="button"
                  aria-label="בחירה מרובה"
                  aria-pressed={selectMode}
                  onClick={() => setSelectMode((value) => !value)}
                  className={cn("shrink-0 rounded-md p-1.5 transition", selectMode ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted")}
                >
                  <List className="h-4 w-4" />
                </button>
              )}
              {groups.length > 0 && <span className="ms-auto px-2 text-[13px] text-muted-foreground">{selection.length}/{groups.length}</span>}
            </div>

            {(loading || syncing) && <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
            {!loading && !syncing && groups.length === 0 && <div className="p-4 text-center text-[14px] text-muted-foreground">אין קבוצות זמינות</div>}

            {!loading && groups.length > 0 && (
              <div className="min-w-0 max-w-full overflow-hidden">
                {selectMode && (
                  <Button type="button" variant="ghost" role="checkbox" aria-checked={someSelected ? 'mixed' : allSelected}
                    aria-label="בחר הכל" disabled={loading} onClick={(event) => { event.stopPropagation(); toggleAll(); }}
                    className="flex h-auto w-full min-w-0 items-center justify-start gap-3 rounded-none border-b border-border bg-muted/40 px-3 py-2">
                    <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded border", allSelected ? "border-primary bg-primary text-primary-foreground" : someSelected ? "border-primary bg-primary/30 text-primary-foreground" : "border-border bg-background")}>
                      {allSelected && <Check className="h-3 w-3" />}
                      {someSelected && <span className="h-0.5 w-2 rounded bg-primary-foreground" />}
                    </span>
                    <span className="flex-1 text-[15px] font-semibold text-foreground">בחר הכל</span>
                  </Button>
                )}
                <div className="max-h-[45vh] min-h-[120px] divide-y divide-border overflow-y-auto overscroll-contain" style={{ touchAction: 'pan-y' }}>
                  {groups.map((group, index) => {
                    const active = isSelected(group);
                    return (
                      <div key={group.group_id}>
                        {groups[index - 1]?.identityLabel !== group.identityLabel && <div className="border-b border-border bg-muted px-3 py-2 text-[13px] font-semibold text-foreground">{group.identityLabel}</div>}
                        <div className={cn("flex w-full min-w-0 items-center gap-2 px-3 py-2", active ? "bg-primary/5" : "bg-background hover:bg-muted/30")}>
                          <Button type="button" variant="ghost" role="checkbox" aria-checked={active} aria-label={group.group_name}
                            disabled={loading} onClick={(event) => { event.stopPropagation(); toggle(group.group_id); }}
                            className="h-auto min-w-0 flex-1 justify-start gap-3 whitespace-normal rounded-none p-0 text-right hover:bg-transparent">
                            {selectMode && <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded border", active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background")}>{active && <Check className="h-3 w-3" />}</span>}
                            <FacebookGroupAvatar src={group.group_icon} className="h-7 w-7" iconClassName="h-3.5 w-3.5" />
                            <span title={group.group_name} className="min-w-0 flex-1 truncate whitespace-nowrap text-[15px] font-medium text-foreground">{shortenName(group.group_name)}</span>
                            {typeof group.member_count === "number" && group.member_count > 0 && <span dir="ltr" className="shrink-0 text-[12px] text-muted-foreground tabular-nums">{group.member_count >= 1e6 ? `${(group.member_count / 1e6).toFixed(1).replace(/\.0$/, '')}M` : group.member_count >= 1e3 ? `${(group.member_count / 1e3).toFixed(1).replace(/\.0$/, '')}K` : group.member_count}</span>}
                          </Button>
                          {group.group_url && (
                            <Button variant="ghost" size="icon" type="button" title="פתח קבוצה בלשונית חדשה"
                              onClick={(event) => { event.stopPropagation(); openExternal(group.group_url); }}
                              className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                              <ExternalLink className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </PopoverContent>
        </Popover>

        <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label="הוספת קבוצה ידנית" title="הוספת קבוצה ידנית"
          onClick={() => setManualOpen((value) => !value)}>
          <Plus className="h-4 w-4" />
        </Button>
      </div>

      <GroupDiscoveryDialog open={discoveryOpen} onOpenChange={setDiscoveryOpen} onJoined={() => void load()} />
      {loadError && <div role="alert" className="text-[13px] text-destructive">רענון הקבוצות נכשל. נסו שוב.</div>}

      {manualOpen && (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border border-border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]">
          <input value={manualName} onChange={(event) => setManualName(event.target.value)} placeholder="שם קבוצה" maxLength={120}
            className="w-full min-w-0 rounded-md border border-border bg-background px-2 py-1.5 text-[15px] text-foreground" />
          <input value={manualUrl} onChange={(event) => setManualUrl(event.target.value)} placeholder="קישור הקבוצה בפייסבוק" dir="ltr" maxLength={500}
            className="w-full min-w-0 rounded-md border border-border bg-background px-2 py-1.5 text-[15px] text-foreground" />
          <Button type="button" variant="outline" onClick={addManualGroup} disabled={addingManual}>
            {addingManual ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            הוסף
          </Button>
        </div>
      )}
    </div>
  );
};

export default CampaignGroupSelector;
