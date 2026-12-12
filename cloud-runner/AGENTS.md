# cloud-runner rules
- Cloud group posts run in the linked GoLogin profile when present (local cookies otherwise) and report `stage · code: reason`, never generic cloud_task_failed (cloud-runner/groupPost.js). Why: fresh headless Chromium on Railway gets Facebook login walls; failures must be diagnosable.
- monitor_scan is read-only, bounded per source and saves batches through an app-origin/token-checked callback; monitor sends verify outgoing text and retain uncertainty without replay. Why: no unsolicited sends or false delivery.

- Session checks read existing Facebook tabs only, never create, navigate or close tabs; disconnect the automation client after every check. Why: preserve human login and avoid tab loops.
