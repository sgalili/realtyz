# WhatsApp reply routing

- Official visitor introductions use a deduplicated public welcome before AI; silent onboarding permits only service-authenticated replies to a claimed, recent inbound message, never unsolicited sends. Trusted inbound phone-number identity stays on official reply dispatch. Why: prompt replies without tenant tools, transport switching or consent bypass.

- Official Meta IDs (META_WABA_ID, META_WA_PHONE_NUMBER_ID) live in secrets; wa_providers rows hold display/health only, so official-WhatsApp functions fall back to them. Why: rows lack IDs.

- Due Facebook cloud jobs keep their reserved timestamp, use atomic claims and exact-job authorized wakeups; test jobs verify the saved Super Admin target without rotating or inventing membership. Manual-review/settled posts never auto-replay. Why: prevent cutoff starvation, duplicate posts and false completion.
- Avatar lookups use only saved workspace/platform Green credentials (greenApiCreds.ts selects existing columns only), never scanner credentials. Why: scanner line stays separate; a bad column silently skipped the real instance.
