import { useState } from 'react';
import { RitaModeSelector } from '@/components/RitaModeSelector';
import { RitaAutomationIcon } from '@/components/RitaAutomationIcon';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { workspaceModePatch, workspaceRitaMode } from '@/lib/ritaMode';
import { useWindowNudge, WindowNudgeSettings } from './WindowNudgeCard';
import { WelcomeWhatsAppSettings } from './WelcomeWhatsAppCard';

/**
 * Super Admin users: one automation button in the hero. Its face is the current state (the chosen identity photo with the
 * robot in the corner, green automatic, orange semi; the bare robot when off), and it opens every users automation together
 * in the app's automation menu: Rita's mode and identity, the nudge before the window closes, and the welcome message.
 */
export function UsersAutomationButton() {
  const { settings, update, isUpdating } = usePlatformSettings();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mode = workspaceRitaMode(settings);
  // Keeps the nudge's line in step with Rita's identity, as the old line under the tabs did, even while the menu is closed.
  useWindowNudge({ sync: true });
  return <>
    <Button
      type="button"
      variant="ghost"
      size="icon"
      title="אוטומציות משתמשים"
      aria-label="אוטומציות משתמשים"
      aria-haspopup="dialog"
      aria-expanded={open}
      className="h-11 w-11 rounded-md text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground focus-visible:ring-2 focus-visible:ring-primary-foreground/40"
      onClick={() => setOpen(true)}
    >
      <span data-rita-avatar-state={mode === 'off' ? 'inactive' : mode} className="inline-flex p-[10px] -m-[10px]">
        <RitaAutomationIcon mode={mode} size={28} />
      </span>
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="flex max-h-[calc(100dvh-2rem)] max-w-lg flex-col overflow-hidden p-0">
        <DialogHeader className="sr-only">
          <DialogTitle>אוטומציות משתמשים</DialogTitle>
          <DialogDescription>מצב ריטה, פנייה לפני סגירת החלון והודעת ברוכים הבאים</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-4 overflow-y-auto px-4 pb-4 pe-5 pt-14 sm:px-6 sm:pb-6 sm:pe-7">
          <div className="space-y-1">
            <h2 className="text-base font-bold">איך ריטה עונה למשתמשים בוואטסאפ</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">התראה בלבד: אתה עונה בעצמך. חצי אוטומט: ריטה מכינה טיוטה ואתה מאשר. אוטומטי: ריטה עונה לבד. בחצי אוטומט ובאוטומטי בוחרים אם היא עונה בשמך או בשם ריטה.</p>
          </div>
          <RitaModeSelector className="w-full [&_button]:flex-1" value={mode} disabled={isUpdating} label="מצב ריטה בשיחות עם המשתמשים"
            onChange={next => update(workspaceModePatch(next)).then(() => setError(null), e => { setError(e instanceof Error ? e.message : 'השמירה נכשלה'); })} />
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          <p className="text-xs text-muted-foreground">זו ברירת המחדל לכל המשתמשים. למשתמש מסוים משנים מהאייקון בפינה השמאלית התחתונה של הכרטיס שלו.</p>
          <h2 className="pt-1 text-sm font-bold text-muted-foreground">הודעות אוטומטיות</h2>
          <WindowNudgeSettings />
          <WelcomeWhatsAppSettings />
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
