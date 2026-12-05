type MetaConfig = { phone_number_id?: unknown; access_token?: unknown; api_version?: unknown };
export async function checkOfficialMetaReadiness(config: MetaConfig | null, request: typeof fetch = fetch) {
  if (!config?.phone_number_id || !config.access_token) return { ready: false, reason: 'official_meta_not_configured' };
  if (!/^\d+$/.test(String(config.phone_number_id))) return { ready: false, reason: 'official_meta_not_configured' };
  const version = /^v\d+\.\d+$/.test(String(config.api_version)) ? String(config.api_version) : 'v26.0';
  try {
    const response = await request(`https://graph.facebook.com/${version}/${config.phone_number_id}?fields=display_phone_number`, { headers: { Authorization: `Bearer ${config.access_token}` }, signal: AbortSignal.timeout(5000), redirect: 'error' });
    return response.ok ? { ready: true, reason: null } : { ready: false, reason: 'official_meta_unavailable' };
  } catch { return { ready: false, reason: 'official_meta_unavailable' }; }
}