# cloud-runner rules
- Cloud group posts run in the linked GoLogin profile when present (local cookies otherwise) and report `stage · code: reason`, never generic cloud_task_failed (cloud-runner/groupPost.js). Why: fresh headless Chromium on Railway gets Facebook login walls; failures must be diagnosable.
