/** Read only eligibility/registry facts, never inventory, contacts, office art or provider data. */
import { contactReadPool } from './contactReadPool.ts';
type Admin = any;
async function pages<T>(read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) { const { data, error } = await read(from, from + 999); if (error) throw error; out.push(...(data ?? [])); if ((data?.length ?? 0) < 1000) return out; }
}
export async function registryTargets(admin: Admin, signal?: AbortSignal): Promise<string[]> {
  const abort = signal ?? new AbortController().signal;
  const pool = contactReadPool(abort);
  const chunked = async <T,>(ids: string[], read: (part: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>) => {
    const result = await pool<T>(ids, read);
    if (result.error) throw result.error;
    return result.data ?? [];
  };
  const [rows, pending] = await Promise.all([
    pages<any>((f, t) => admin.from('admin_broker_onboarding').select('user_id,imported_license_number').not('import_source', 'is', null).is('first_invitation_at', null).is('email_invited_at', null).is('invitation_message_id', null).is('first_login_at', null).order('user_id').range(f, t).abortSignal(abort)),
    pages<string>((f, t) => admin.rpc('pending_import_account_ids').range(f, t).abortSignal(abort) as any),
  ]);
  const pendingSet = new Set(pending); const eligible = rows.filter(r => pendingSet.has(r.user_id)); const ids = eligible.map(r => r.user_id);
  if (!ids.length) return [];
  const [profiles, verified, licenses, devs, noMatches] = await Promise.all([
    chunked<any>(ids, p => admin.from('profiles').select('id,broker_license_number,locked_broker_name').in('id', p).abortSignal(abort)),
    chunked<any>(ids, p => admin.from('broker_license_verifications').select('user_id,license_number,verified_at').in('user_id', p).abortSignal(abort)),
    chunked<any>(ids, p => admin.from('admin_approved_broker_licenses').select('user_id,license_number').in('user_id', p).abortSignal(abort)),
    chunked<any>(ids, p => admin.from('user_roles').select('user_id').in('user_id', p).eq('role', 'developer').abortSignal(abort)),
    chunked<any>(ids, p => admin.from('broker_registry_no_matches').select('broker_id,license_number').in('broker_id', p).abortSignal(abort)),
  ]);
  const first = <T,>(list: T[], key: (x: T) => string) => { const m = new Map<string, T>(); for (const x of list) if (!m.has(key(x))) m.set(key(x), x); return m; };
  const pM = first(profiles, x => x.id), vM = first(verified, x => x.user_id), lM = first(licenses, x => x.user_id);
  const devSet = new Set(devs.map(d => d.user_id)), noMatch = new Set(noMatches.map(r => `${r.broker_id}:${r.license_number}`));
  return eligible.filter(r => {
    const p = pM.get(r.user_id), v = vM.get(r.user_id);
    if (devSet.has(r.user_id) || v?.verified_at || p?.locked_broker_name) return false;
    const license = p?.broker_license_number || v?.license_number || lM.get(r.user_id)?.license_number || r.imported_license_number || '';
    return !noMatch.has(`${r.user_id}:${license}`);
  }).map(r => r.user_id);
}
