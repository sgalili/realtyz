
- Listing photo vision uses Gemini Flash plus media_vision_cache keyed by URL+advertiser. Why: it was the dominant repeated gpt-6-astra cost.

- Rita broker introductions and prompts share ritaBrokerMessaging; public mode and existing broker context select wording only, never roles or entitlements. Why: consistent grounded WhatsApp/chat replies without multi-role leakage.
- brokerScannerStatus performs independent read-only queries in parallel with the endpoint's abort signal; authorization stays in the endpoint. Why: reduce status deadlines without retrying sends or exposing scanner data.
- Contact list enrichment uses one request-local six-slot read pool, paginates eligibility/counts and cancels queued reads at the deadline; simultaneous identical client reads share only in-flight work keyed by authenticated session. Why: avoid incomplete counts, serial timeouts and duplicate loads without caching private data or changing eligibility.
- Fetches of caller- or page-supplied URLs use safeFetch.ts (public-address check per redirect hop, size caps). Why: prevent SSRF.
- General/real-time questions use the web_lookup tool → webGrounding.ts (Gemini Flash + google_search via the gateway); user data never goes there. Why: live answers for chat and phone without leaking CRM data.
- Registry start reads only paginated waiting eligibility and exact registry facts through one six-slot abortable pool after Super Admin authorization; it never fetches enriched contact lists. Why: verification must not depend on inventory/contact loading or provider availability.

- Facebook GoLogin sync uses the server-linked profile: explicit sync/scans refresh before stale DB flags; passive status never stops the window. Why: avoid false expiry without interrupting users.
- Tours: Rita's schedule_tour writes property_tours (lead_id, ends_at, location, lifecycle_stage); DB triggers log the client timeline, create before/after reminders (calendar_sync=false) and advance stages from tour_agreement documents; only the tour row syncs to Google. Rita asks before any send and links to /signatures?lead&tour prefill. Why: one structured tour record, no duplicate calendar events or unapproved sends.

- Rita reply buttons come only from ritaActionLinks.ts (in-app paths); search_schedule/update_task/update_tour run broker-only and scoped to the active workspace owner. Why: actionable replies without exposing records to clients.
- Google Calendar autosync tries the record creator's own connection (social_connections keyed by their user id) before the workspace owner's; patch/delete try both. Why: personal calendars with office fallback.
- Rita website, WhatsApp and voice adapters resolve access through ritaActorPolicy using channel-verified identity, workspace and lead-facing context; roleless users and ambiguous phone matches never inherit internal access. Why: one permission model without tenant or client escalation.
- Approved personal WhatsApp ingress is persisted in personal_whatsapp_inbound_events before callback acknowledgement; duplicates are idempotent, failed callbacks stay pending for provider retry, and missing reply permissions force manual mode. Why: continuous authorized replies without lost inbound events or permissionless sends.
- Rita find requests always run dualPropertySearch.ts: market_listings Yad2 pool plus every workspace listing regardless of status/publication, with per-source counts before any alternative suggestions. Why: complete results before asking to change budget or area.

- Cross-version client helpers expose only the database methods they use, with explicit client generics. Why: avoid incompatible SDK class identities and inferred never schemas.
- Recipient authorization requires every referenced record to exist; selected WhatsApp leads bind destination and routing to their saved workspace. Why: prevent missing-ID and destination-substitution bypasses.
- Email, SMS and voice broadcasts require canSendForWorkspace (owner or client-handling member), refuse view-only demo accounts and bind recipients to saved clients of that verified workspace or server-linked partner clients. Why: no sending in another office's name or to its clients.
- Sign-in codes are six digits (newLoginCode, src/lib/otpPolicy.ts); each guess is claimed through claim_whatsapp_login_attempt before comparison and a number locks after 15 wrong guesses in 24 hours. Why: no parallel-guess bypass.
- A saved Meta business account id pairs only with its own saved token (pairedWabaCredentials); platform tokens target only the platform account. Partner rewards need phone-ownership evidence, never a typed name. Why: no borrowed credentials or invented inquiries.
