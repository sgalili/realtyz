import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { AlertCircle, Check, History, Loader2, Quote, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabaseClient';
import { enrichLeadFromHistory, type LeadHistoryEnrichmentSummary } from '@/lib/leadEnrichment.functions';
import { ENRICHMENT_FIELD_LABELS, type EnrichmentFieldKey, type EnrichmentValue } from '@/lib/leadHistoryEnrichment';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface EnrichmentRecord {
  id: string;
  field_key: EnrichmentFieldKey;
  field_value: unknown;
  source_label: string;
  source_channel: string | null;
  source_at: string | null;
  evidence: string;
  verification_status: 'pending' | 'verified';
  verified_at: string | null;
}

function displayValue(field: EnrichmentFieldKey, value: EnrichmentValue | unknown): string {
  if (field === 'budget_max' && Number.isFinite(Number(value))) {
    return `₪${new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 }).format(Number(value))}`;
  }
  if (field === 'sqm_min') return `${String(value)} מ״ר`;
  return String(value ?? '');
}

export default function LeadHistoryEnrichment({ lead }: { lead: any }) {
  const queryClient = useQueryClient();
  const runEnrichment = useServerFn(enrichLeadFromHistory);
  const [running, setRunning] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [summary, setSummary] = useState<LeadHistoryEnrichmentSummary | null>(null);
  const isDemo = Boolean(lead?.is_demo) || String(lead?.id ?? '').startsWith('demo-');

  const { data: records = [], isLoading } = useQuery({
    queryKey: ['lead-field-enrichments', lead.id],
    enabled: !isDemo,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('lead_field_enrichments')
        .select('id,field_key,field_value,source_label,source_channel,source_at,evidence,verification_status,verified_at')
        .eq('lead_id', lead.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as EnrichmentRecord[];
    },
  });

  if (isDemo) return null;

  async function run() {
    setRunning(true);
    try {
      const result = await runEnrichment({ data: { leadId: lead.id, workspaceId: lead.workspace_owner_id } });
      setSummary(result);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['lead-field-enrichments', lead.id] }),
        queryClient.invalidateQueries({ queryKey: ['leads-infinite'] }),
        queryClient.invalidateQueries({ queryKey: ['lead-single'] }),
        queryClient.invalidateQueries({ queryKey: ['buyer-search'] }),
      ]);
      if (result.filled.length) toast.success(`הושלמו ${result.filled.length} שדות; כולם מסומנים לאימות ידני`);
      else toast.info('לא נמצאו פרטים מפורשים חדשים למילוי');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'השלמת הפרטים נכשלה');
    } finally {
      setRunning(false);
    }
  }

  async function verify(record: EnrichmentRecord) {
    setVerifyingId(record.id);
    try {
      const { data, error } = await supabase.rpc('verify_lead_field_enrichment', { _enrichment_id: record.id });
      if (error) throw error;
      if (!data) toast.info('הנתון כבר אומת');
      else toast.success(`${ENRICHMENT_FIELD_LABELS[record.field_key]} אומת ידנית`);
      await queryClient.invalidateQueries({ queryKey: ['lead-field-enrichments', lead.id] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'אימות הנתון נכשל');
    } finally {
      setVerifyingId(null);
    }
  }

  const pending = records.filter((record) => record.verification_status === 'pending');

  return (
    <section className="space-y-3 rounded-lg border bg-card p-3" aria-label="השלמת פרטים מהיסטוריית הלקוח">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-foreground">השלמת פרטים מההיסטוריה</h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">רק מידע מפורש מהודעות, צ׳אטים, פעילויות והערות. שדות קיימים נשמרים ולא נדרסים.</p>
        </div>
        {pending.length > 0 && <Badge variant="outline" className="shrink-0">{pending.length} ממתינים לאימות</Badge>}
      </div>
      <Button type="button" variant="outline" className="w-full gap-2" onClick={run} disabled={running}>
        {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <History className="h-4 w-4" />}
        {running ? 'מנתח את כל ההיסטוריה…' : 'נתח והשלם פרטים חסרים'}
      </Button>

      {summary && (
        <div className="space-y-3 rounded-md border bg-muted/30 p-3" data-testid="history-enrichment-summary">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold">סיכום הביצוע</h4>
            <Badge variant="secondary">{summary.filled.length} שדות הושלמו</Badge>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            נבדקו {summary.sourceCount} מקורות. {summary.preservedFields.length} שדות קיימים נשמרו ללא שינוי.
          </p>
          {summary.filled.length > 0 && (
            <div className="space-y-2">
              <h5 className="text-xs font-bold">שדות שהושלמו ומומלץ לאמת</h5>
              {summary.filled.map((field) => (
                <div key={field.fieldKey} className="rounded-md border bg-card p-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">{field.label}</span>
                    <Badge variant="outline">ממתין לאימות</Badge>
                  </div>
                  <p className="mt-1 font-semibold">{displayValue(field.fieldKey, field.value)}</p>
                  <p className="mt-1 text-muted-foreground">מקור: {field.sourceLabel}</p>
                  <p className="mt-1 leading-5 text-muted-foreground">„{field.evidence}”</p>
                </div>
              ))}
            </div>
          )}
          {summary.conflicts.length > 0 && (
            <div className="space-y-2 rounded-md border border-destructive/30 p-2">
              <h5 className="flex items-center gap-1.5 text-xs font-bold"><AlertCircle className="h-3.5 w-3.5" /> נשארו ריקים עקב ערכים סותרים</h5>
              {summary.conflicts.map((conflict) => (
                <p key={conflict.fieldKey} className="text-xs leading-5">
                  {ENRICHMENT_FIELD_LABELS[conflict.fieldKey]}: {conflict.values.map((value) => displayValue(conflict.fieldKey, value)).join(' / ')}
                </p>
              ))}
            </div>
          )}
          {!summary.filled.length && !summary.conflicts.length && (
            <p className="text-xs text-muted-foreground">כל השדות המפורשים כבר קיימים, או שלא נמצא מידע ודאי חדש.</p>
          )}
        </div>
      )}

      {!isLoading && records.length > 0 && (
        <div className="space-y-2 border-t pt-3">
          <h4 className="flex items-center gap-1.5 text-xs font-bold"><ShieldCheck className="h-4 w-4" /> מקורות ואימות שדות</h4>
          {records.map((record) => (
            <article key={record.id} className="space-y-2 rounded-md border p-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">{ENRICHMENT_FIELD_LABELS[record.field_key]}</span>
                {record.verification_status === 'verified'
                  ? <Badge variant="secondary" className="gap-1"><Check className="h-3 w-3" /> אומת ידנית</Badge>
                  : <Badge variant="outline">דורש אימות ידני</Badge>}
              </div>
              <p className="font-semibold">{displayValue(record.field_key, record.field_value)}</p>
              <p className="text-muted-foreground">מקור: {record.source_label}</p>
              <p className="flex items-start gap-1.5 leading-5 text-muted-foreground"><Quote className="mt-1 h-3 w-3 shrink-0" /> <span>{record.evidence}</span></p>
              {record.verification_status === 'pending' && (
                <Button type="button" size="sm" variant="ghost" className="h-8 gap-1.5 px-2" disabled={verifyingId === record.id} onClick={() => verify(record)}>
                  {verifyingId === record.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  אישור הנתון
                </Button>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
