import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { HandSignature } from '@/components/icons/HandSignature';
import { supabase } from '@/integrations/supabase/client';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { InlineLabeledField } from '@/components/forms/InlineLabeledField';
import { signatureStatusHebrew } from '@/lib/signatureStatus';

type SignatureDoc = { id: string; title: string | null; status: string; created_at: string };

/** Separate digital-signature status menu; shown only after a document was sent to this client. */
export function LeadSignatureStatusSelect({ leadId }: { leadId: string }) {
  const { data: docs = [] } = useQuery({
    queryKey: ['lead-signature-docs-status', leadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('closing_documents')
        .select('id, title, status, created_at')
        .eq('lead_id', leadId)
        .neq('status', 'draft')
        .order('created_at', { ascending: false })
        .limit(10);
      if (error) throw error;
      return (data ?? []) as SignatureDoc[];
    },
  });
  const [selected, setSelected] = useState<string | undefined>();
  useEffect(() => setSelected(docs[0]?.id), [docs]);
  if (!docs.length) return null;
  const label = 'סטטוס חתימה דיגיטלית';
  return (
    <div className="p-3 rounded-lg bg-slate-100 border border-slate-200">
      <InlineLabeledField icon={<HandSignature className="h-3.5 w-3.5 text-orange-500" />} label={label}>
        <Select value={selected} onValueChange={setSelected}>
          <SelectTrigger aria-label={label} className="h-8 text-sm font-semibold text-slate-900 bg-white">
            <SelectValue placeholder={label} />
          </SelectTrigger>
          <SelectContent>
            {docs.map((doc) => (
              <SelectItem key={doc.id} value={doc.id}>
                {docs.length > 1 && doc.title ? `${signatureStatusHebrew(doc.status)} · ${doc.title}` : signatureStatusHebrew(doc.status)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </InlineLabeledField>
    </div>
  );
}
