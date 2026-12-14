import type { Database } from '@/integrations/supabase/types';
import { useServerFn } from '@tanstack/react-start';
import { useAuth } from '@/hooks/useAuth';
import { saveMonitorRule } from '@/lib/fbMonitor.functions';
import { ruleSettings } from '@/lib/monitorRuleView';
import { MonitoringRuleForm, type MonitoringFormValue } from './MonitoringRuleForm';
import { readMonitoringTreatment, saveMonitoringTreatment } from '@/lib/monitoringPresentation';
import { toast } from 'sonner';
type Rule = Database['public']['Tables']['fb_monitor_rules']['Row'];
export function FbMonitorRuleEditor({ workspace, rule, groups, loading = false, error = false, onClose, onSaved, pageId = null, monitors, onCreated }: { onCreated?: (id: string) => void; pageId?: string | null; monitors?: import('react').ReactNode; workspace: string; rule: Rule | null; groups: Array<{ group_id: string; group_name: string | null }>; pages?: Array<{ page_id: string; page_name: string | null }>; loading?: boolean; error?: boolean; onClose: () => void; onSaved: () => void; initialKeywords?: string }) {
  const save = useServerFn(saveMonitorRule);
  const { user } = useAuth();
  const key = (id: string) => `toraff:monitor-treatment:fb:${user?.id}:${workspace}:${id}`;
  async function submit(value: MonitoringFormValue) {
    const result = await save({ data: { workspace, ...(rule ? { id: rule.id } : {}), rule: {
      name: value.keywords.join(' · ').slice(0, 100), keywords: value.keywords, exclude_keywords: rule?.exclude_keywords ?? [], cities: rule?.cities ?? [], intent: (rule?.intent ?? 'any') as 'any' | 'buy' | 'rent' | 'sell_private' | 'recommendation',
      scan_scope: (rule?.scan_scope ?? 'groups') as 'groups' | 'page' | 'both', group_scope: value.groupIds.length ? 'replace' : 'connected', extra_group_ids: value.groupIds, page_ids: rule?.page_ids?.length ? rule.page_ids : pageId ? [pageId] : [], deal_type: (rule?.deal_type ?? 'any') as 'any' | 'sale' | 'rent', budget_min: rule?.budget_min ?? null, budget_max: rule?.budget_max ?? null, scan_days: value.days, treatment: value.treatment,
    } } });
    saveMonitoringTreatment(key(result.id), value.treatment);
    toast.success('הניטור נשמר והופעל'); onCreated?.(result.id); onSaved(); onClose();
  }
  return <MonitoringRuleForm {...(rule ? { initial: { keywords: rule.keywords, ...ruleSettings(rule, key(rule.id)) } } : {})} monitors={monitors} groups={groups.map(g => ({ id: g.group_id, name: g.group_name ?? g.group_id, photo: (g as { group_icon?: string | null }).group_icon ?? null }))} loading={loading} error={error} onRefresh={onSaved} onSave={submit} onCancel={onClose} />;
}
