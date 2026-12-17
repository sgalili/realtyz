// Each edge function reports the revision it was deployed with the first time it boots, so the Super Admin
// deploy page marks it by itself (no manual ticking). The rev must equal the function's rev in src/lib/deployManifest.ts.
// The deploy page wakes pending functions with a harmless OPTIONS request, which boots them.
export function reportDeployed(name: string, rev: string) {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return;
  fetch(`${url}/rest/v1/deploy_function_marks?on_conflict=name`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ name, rev, marked_at: new Date().toISOString(), marked_by: null }),
  }).catch(e => console.error('[deploy-mark]', name, e));
}
