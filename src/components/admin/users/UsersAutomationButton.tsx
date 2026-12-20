import { useState } from 'react';
import { RitaAutomationIcon } from '@/components/RitaAutomationIcon';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { workspaceRitaMode } from '@/lib/ritaMode';
import { WindowNudgeSettings } from './WindowNudgeCard';
import { WelcomeWhatsAppSettings } from './WelcomeWhatsAppCard';

/**
 * Super Admin users: one automation button in the hero. Its face is the current state (the chosen identity photo with the
 * robot in the corner, green automatic, orange semi; the bare robot when off), and it opens the automatic messages: the follow up
 * and the welcome, each with its own line. No blanket mode for every user here: each user's mode stays on their own card.
 */
export function UsersAutomationButton() {
  const { settings } = usePlatformSettings();
  const [open, setOpen] = useState(false);
  const mode = workspaceRitaMode(settings);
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
          <DialogDescription>פנייה חוזרת והודעת ברוכים הבאים</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-4 overflow-y-auto px-4 pb-4 pe-5 pt-14 sm:px-6 sm:pb-6 sm:pe-7">
          <h2 className="text-base font-bold">הודעות אוטומטיות</h2>
          <WindowNudgeSettings />
          <WelcomeWhatsAppSettings />
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
