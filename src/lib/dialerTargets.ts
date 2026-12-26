import { supabase } from '@/lib/supabaseClient';

/** An Israeli mobile as it is stored (9725XXXXXXXX), or null for anything else. */
export function dialerPhoneKey(raw: string | null | undefined): string | null {
  const digits = String(raw ?? '').replace(/\D/g, '');
  const local = digits.startsWith('972') ? digits.slice(3) : digits.startsWith('0') ? digits.slice(1) : digits;
  return /^5\d{8}$/.test(local) ? `972${local}` : null;
}

export type DialerLeadTarget = { id: string; phone: string };

/**
 * Uploaded or pasted numbers are called only as saved clients of the workspace:
 * numbers already saved are reused, new ones are saved once, and invalid numbers are returned separately.
 */
export async function ensureDialerLeads(phones: string[], workspaceOwnerId: string): Promise<{ targets: DialerLeadTarget[]; invalid: number }> {
  const keys = [...new Set(phones.map(dialerPhoneKey).filter((key): key is string => !!key))];
  const invalid = new Set(phones).size - keys.length;
  const byKey = new Map<string, string>();
  for (let index = 0; index < keys.length; index += 100) {
    const chunk = keys.slice(index, index + 100);
    const variants = chunk.flatMap(key => [key, `+${key}`, `0${key.slice(3)}`]);
    const { data, error } = await supabase.from('leads').select('id, phone_number').eq('workspace_owner_id', workspaceOwnerId).in('phone_number', variants);
    if (error) throw error;
    for (const row of data ?? []) {
      const key = dialerPhoneKey(row.phone_number);
      if (key && !byKey.has(key)) byKey.set(key, row.id);
    }
  }
  for (const key of keys) {
    if (byKey.has(key)) continue;
    const { data, error } = await supabase.from('leads')
      .insert({ phone_number: key, workspace_owner_id: workspaceOwnerId, assigned_to: workspaceOwnerId, status: 'new', lead_stage: 'new' } as never)
      .select('id').maybeSingle();
    if (!error && data) byKey.set(key, (data as { id: string }).id);
  }
  return { targets: keys.flatMap(key => { const id = byKey.get(key); return id ? [{ id, phone: key }] : []; }), invalid: invalid + keys.filter(key => !byKey.has(key)).length };
}
