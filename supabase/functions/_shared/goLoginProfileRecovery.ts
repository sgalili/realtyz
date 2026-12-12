/** Exact owner names only: never attach an arbitrary profile from the shared account. */
export async function findSavedGoLoginProfile(token: string, name: string, request: typeof fetch = fetch): Promise<string | null> {
  const foundIds = new Set<string>();
  let scanned = 0;
  for (let page = 1; page <= 20; page++) {
    const response = await request(`https://api.gologin.com/browser/v2?page=${page}`, {
      headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`profile_list_${response.status}`);
    const body = await response.json();
    const rows = Array.isArray(body) ? body : body?.profiles;
    if (!Array.isArray(rows)) throw new Error('profile_list_invalid');
    const matches = rows.filter(row => row?.name === name && /^[a-f0-9]{24}$/i.test(String(row?.id ?? row?._id ?? '')));
    for (const match of matches) foundIds.add(String(match.id ?? match._id));
    if (foundIds.size > 1) throw new Error('profile_recovery_ambiguous');
    scanned += rows.length;
    if (rows.length === 0 || (typeof body?.allProfilesCount === 'number' ? scanned >= body.allProfilesCount : rows.length < 30)) return [...foundIds][0] ?? null;
  }
  throw new Error('profile_list_incomplete');
}