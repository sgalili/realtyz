import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { GoogleBrandGlyph, GoogleServiceConnectCard } from '@/components/profile/GoogleServiceConnectCard';
import { isRememberedConnected } from '@/lib/connectionStatusCache';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';

/**
 * Scheduled posts: the official Google Calendar mark in the hero. Not connected yet, it opens the connect window;
 * connected, the same window shows the sync state and opens the calendar itself.
 */
export function GoogleCalendarHeroButton() {
  const [open, setOpen] = useState(false);
  const workspaceId = useActiveWorkspaceOwnerId();
  const connected = isRememberedConnected('google_calendar', workspaceId) || isRememberedConnected('google_calendar');
  return <>
    <Button size="icon" variant="ghost" aria-label="יומן גוגל" title="יומן גוגל" className="h-10 w-10 rounded-full bg-white/95 hover:bg-white" onClick={() => setOpen(true)}>
      <GoogleBrandGlyph brand="calendar" className="!h-6 !w-6" />
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="max-w-md text-right">
        <DialogHeader className="text-right">
          <DialogTitle className="flex items-center gap-2"><GoogleBrandGlyph brand="calendar" />יומן גוגל</DialogTitle>
          <DialogDescription>כל פרסום מתוזמן, סיור ופגישה מסונכרנים ליומן גוגל שלך, כדי שתראה הכול במקום אחד.</DialogDescription>
        </DialogHeader>
        <GoogleServiceConnectCard platform="google_calendar" title="סנכרון יומן גוגל" hint="" brand="calendar" ctaLabel="התחברות ליומן גוגל" />
        {connected && <Button asChild className="btn-green-3d w-full gap-2 rounded-full font-bold text-white" style={{ backgroundColor: '#16a34a' }}>
          <a href="https://calendar.google.com/calendar/r" target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />פתיחת יומן גוגל</a>
        </Button>}
      </DialogContent>
    </Dialog>
  </>;
}
