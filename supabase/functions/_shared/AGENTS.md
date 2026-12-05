
- Listing photo vision uses Gemini Flash plus media_vision_cache keyed by URL+advertiser. Why: it was the dominant repeated gpt-6-astra cost.

- Rita broker introductions and prompts share ritaBrokerMessaging; public mode and existing broker context select wording only, never roles or entitlements. Why: consistent grounded WhatsApp/chat replies without multi-role leakage.
- brokerScannerStatus performs independent read-only queries in parallel with the endpoint's abort signal; authorization stays in the endpoint. Why: reduce status deadlines without retrying sends or exposing scanner data.
- Fetches of caller- or page-supplied URLs use safeFetch.ts (public-address check per redirect hop, size caps). Why: prevent SSRF.
- General/real-time questions use the web_lookup tool → webGrounding.ts (Gemini Flash + google_search via the gateway); user data never goes there. Why: live answers for chat and phone without leaking CRM data.
