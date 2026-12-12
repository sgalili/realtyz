# TORAFF Cloud Runner

Publishes Facebook group posts from the cloud, so posts go out even when your
computer is off.

## How it fits together

1. TORAFF stores each group post in the queue with its publish time.
2. The server dispatches due cloud posts and event-driven group joins to this runner.
3. This runner opens Facebook headlessly with your saved connection, writes the
   post (and the first comment, if any), and reports back "done" or "failed".
4. The status pill on the post card updates automatically.

## Run it

```bash
cd cloud-runner
npm install
CLOUD_WORKER_SHARED_SECRET=<the same secret saved in TORAFF> PORT=8787 npm start
```

Deploy anywhere reachable over HTTPS (Render, Railway, Fly, a VPS). On Render use
a Web Service, build `npm install`, start `npm start`.

Then send me the public URL of the runner (e.g. `https://runner.example.com/`)
and I'll connect it to TORAFF. Nothing else is needed on your side.

## Notes

- Search stack deployment: deploy `monitorScan.js`, `index.js` and `callback.js` together; set `CLOUD_MONITOR_CALLBACK_ORIGIN=https://toraff.co.il`. Deploy the app's `/api/public/facebook-monitor/callback` before enabling the updated `cloud-social-inbox` handler. `/capabilities` must advertise `monitor_scan` and `monitor_verified_send`. Scans visit each supplied source with bounded feed scrolling and up to eight observed post detail pages; this is not an exhaustive historical archive. Scan cards never send. Only an explicitly enabled per-thread autopilot or broker-approved reply dispatches; uncertain delivery stays blocked for manual review. No failed posts/messages are replayed during deployment.

- Group posts (`groupPost.js`): when the dispatcher sends the linked GoLogin profile, the post is written inside that cloud profile (its proxy, fingerprint and live Facebook login) and the runner only disconnects; without it a local headless Chromium uses the saved cookies. Every failure is reported as `stage · code: reason` (e.g. `session · facebook_sign_in_required`, `composer · not_group_member`, `submit · post_button_disabled`) and logged as `[cloud-post] failed`. `/capabilities` exposes `post_diagnostics: true` and `gologin_posting: true`. Redeploy the complete folder including `groupPost.js`.

- GoLogin session sync: redeploy the complete folder including `sessionSync.js`. `/capabilities` must return `gologin_session_sync: true` and `gologin_non_disruptive_sync: true`. The worker-authenticated `/session-sync` endpoint verifies the server-linked profile over GoLogin CDP, returns cookies only to the vault, and disconnects without closing the user's cloud browser. No extra Railway GoLogin token is needed; the vault supplies it privately. Until both capabilities are deployed, the app uses the saved profile cookie API without stopping any window. Live sync reads existing Facebook tabs only, never creating, navigating or closing tabs. Completion of a login still requires Facebook's actual authorization.

- Set `CLOUD_CALLBACK_ORIGIN` to the Cloud function origin used by the dispatcher; callbacks reject all other origins.
- Redeploy this worker to enable `group_join` and `group_fetch`. Code changes in the app do not redeploy Railway.
- Joined-group scans open `facebook.com/groups/joins/` for the personal profile and `facebook.com/<Page ID>/groups/` for every workspace Page. Scrolling is bounded and each batch is saved before continuing. Titles come from the real group heading/link, with English and Hebrew `Last active` / `פעיל לאחרונה` presence lines removed, and available HTTPS group avatars are included. `/capabilities` exposes `group_scan_version: 5`, `clean_group_titles: true`, `group_avatars: true`, `group_page_scan: true` and `incremental_group_save: true`. Redeploy the complete folder, including `groupScan.js` and `index.js`, before verifying a live scan.
- Redeploy the complete `cloud-runner` directory including `callback.js`; use the same worker secret and dispatcher callback origin. Run `node --test callback.test.js groupScan.test.js` before restart. Verify capabilities, then explicitly refresh memberships in TORAFF. Keep legacy extension-pending posts untouched for manual review; never switch their runner or replay them during connection recovery.
- Group callbacks POST JSON with `action: "fetch_result"`, the dispatched `job_id`, `status: "processing" | "completed" | "failed"`, a `groups` array and optional `error`; authenticate with `x-worker-secret`, not a user token. Each group retains `group_id`, `group_name`, optional `group_icon`, confirmed `is_member` and `page_id` (null for personal). The callback derives workspace ownership from the saved job. Rejected callbacks log the complete HTTP status/body; retries redeliver only the same result, never rerun Facebook actions.
- Joins are serialized per workspace and spaced by two minutes. Facebook approval is never treated as confirmed membership; checkpoints pause the connection.
- Membership questions use only owner-supplied answers with explicit rule consent. Unsupported question types require completion in the remote cloud browser.

- Save your Facebook connection first in Settings → Social networks → "פרסום מהענן".
  Cookies are encrypted before storage and are only decrypted when a job is sent here.
- The runner never stores anything; each job is handled in a fresh browser.
- Facebook changes its interface from time to time; if posting starts failing,
  the selectors in `index.js` are the place to adjust.
