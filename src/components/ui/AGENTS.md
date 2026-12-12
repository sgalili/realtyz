# Shared loading presentation
- Editable multiline Textarea owns DictationMic plus a cursor-aware emoji picker, reserving both icon tracks; compact message inputs share ChatMessageInput. Both insert through native input events without submitting. Why: consistent controlled draft updates without lost text or duplicate microphones.
- Speech capture uses the original AudioContext retained by silentMode with a zero-gain output; ordinary playback remains suspended. Why: quiet-site mode must not disable microphone sampling.
- Loading providers inherit suppression from the account/route boundary; guests and admin returns never register a splash, and welcome slides suppress nested result loading. Why: loading must not hide onboarding or interrupt cached navigation.
- FullPageLoading registers page-level and empty-property-results loading with a persistent centered overlay; inline indicators and populated refreshes remain ordinary. Why: fallback handoffs preserve the configured minimum without blocking local actions.
- The overlay mounts only after loading passes the one-second threshold in src/lib/pageLoadingDuration.ts, so sub-second loads never flash it; once shown, the configured minimum still applies. Why: instant transitions for fast pages without shortening the hold.
- Multi-select lists use src/components/ui/multi-select-controls.tsx. Why: consistency.

- Shared modal roots own dismissal separately from caller busy state; outside/X close presentation only, never abort started operations. Why: avoid stuck overlays while background jobs finish.
- Shared form type scale lives in src/components/ui (Input/Textarea/SelectTrigger text-base+, Label text-base, SelectItem 20px); pages should not override sizes per field. Why: identical sizes across pages.

- SheetContent supports opt-in handleOnly and showClose controls, used by BottomActionSheet for campaign settings; default sheet dismissal remains unchanged. Why: handle-only callers must block overlay and Escape dismissal without affecting other dialogs.
