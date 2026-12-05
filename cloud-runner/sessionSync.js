/** Never log endpoint URLs, tokens, cookies or underlying Puppeteer errors. */
export async function syncGoLoginSession(job, connect) {
  if (typeof job.profile_id !== 'string' || !/^[a-f0-9]{24}$/i.test(job.profile_id) || typeof job.gologin_token !== 'string' || !job.gologin_token) {
    return { status: 400, body: { error: 'invalid_profile_config' } };
  }
  let browser;
  let page;
  try {
    const endpoint = new URL('https://cloudbrowser.gologin.com/connect');
    endpoint.searchParams.set('token', job.gologin_token);
    endpoint.searchParams.set('profile', job.profile_id);
    browser = await connect({ browserWSEndpoint: endpoint.href, protocolTimeout: 15_000 });
    page = await browser.newPage();
    await page.goto('https://www.facebook.com/', { waitUntil: 'domcontentloaded', timeout: 12_000 });
    const cookies = await page.cookies('https://www.facebook.com/');
    const signedIn = !/\/login|\/checkpoint/.test(page.url()) && ['c_user', 'xs'].every(name => cookies.some(cookie => cookie.name === name && cookie.value));
    if (!signedIn) return { status: 200, body: { error: 'facebook_sign_in_required', verified: false } };
    return { status: 200, body: { verified: true, cookies } };
  } catch {
    return { status: 503, body: { error: 'gologin_live_sync_unavailable' } };
  } finally {
    await page?.close().catch(() => {});
    // Disconnect only our automation client; don't close the user's cloud window.
    browser?.disconnect();
  }
}