import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowLeft, Pause, Play } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { WaGroupKeywordMonitor } from '@/components/social/WaGroupKeywordMonitor';
import { FbKeywordMonitor } from '@/components/social/FbKeywordMonitor';
import { CampaignServiceIcon } from './CampaignServiceIcon';
import { readMonitoringActivity, controlMonitoringActivity } from '@/lib/monitoringActivity.functions';
import { toast } from 'sonner';

export function MonitoringIntervention() {
  const workspace = useActiveWorkspaceOwnerId();
  const client = useQueryClient();
  const read = useServerFn(readMonitoringActivity);
  const control = useServerFn(controlMonitoringActivity);
  const [resumeOpen, setResumeOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const activity = useQuery({ queryKey: ['monitoring-activity', workspace], enabled: !!workspace, refetchInterval: 10000,
    queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); return read({ data: { workspace } }); } });
  const paused = activity.data?.paused ?? true;
  const resume = () => { setConfirmed(false); setResumeOpen(true); };
  async function update(pausing: boolean) {
    if (!workspace || busy) return;
    setBusy(true);
    try {
      const next = await control({ data: { workspace, paused: pausing, confirmed: !pausing && confirmed } });
      client.setQueryData(['monitoring-activity', workspace], next);
      setResumeOpen(false);
      await Promise.all(['wa-group-monitor', 'fb-monitor-stack', 'personal-wa-campaign'].map(key => client.invalidateQueries({ queryKey: [key, workspace] })));
      toast.success(pausing ? 'הניטור והפעילויות נעצרו. החשבונות נשארו מחוברים' : 'הפעילות חודשה בהתאם לאישורים השמורים');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'עדכון הפעילות נכשל'); }
    finally { setBusy(false); }
  }
  return <section dir="rtl" className="mx-auto w-full max-w-5xl space-y-5 pb-28">
    <div className="flex items-center justify-between gap-3">
      <Button variant="outline" disabled={busy || !activity.data} onClick={() => paused ? resume() : void update(true)}>{paused ? <Play /> : <Pause />}{paused ? 'חידוש פעילות' : 'עצירת כל הפעילות'}</Button>
      <Button asChild variant="ghost" size="icon"><Link to="/campaigns" search={{ tab: 'create' }} aria-label="חזרה לערוצי ההפצה"><ArrowLeft /></Link></Button>
    </div>
    {activity.isError && <p role="alert" className="text-destructive">לא ניתן לבדוק את מצב הפעילות. <Button variant="link" onClick={() => void activity.refetch()}>בדיקה חוזרת</Button></p>}
    {activity.data && paused && <p role="status" className="border-s-4 border-warning bg-muted px-3 py-2 text-sm">הניטור והפעילויות מושהים. החיפושים, הממצאים והטיוטות נשמרים. החשבונות נשארים מחוברים.</p>}
    <p className="text-sm leading-relaxed text-muted-foreground">בוואטסאפ חיפושים פעילים מנטרים הודעות חדשות בקבוצות שבחרת. בפייסבוק הרצת חיפוש סורקת את המקורות שבחרת. הממצאים נשמרים לטיפול. אישור מענה חל רק על התוכן והיעד שמוצגים. חצי אוטומט מכין טיוטות בלבד. בפייסבוק אישור טייס אוטומטי מאפשר המשך באותה שיחה; בוואטסאפ אישור טייס אוטומטי מאפשר המשך באותה שיחה עד סיומה בלבד. שליחות ממתינות ממשיכות לפי התור והמגבלות גם לאחר יציאה מהעמוד. עצירה חוסמת פעולות חדשות, אך פעולה שכבר נמסרה עשויה להסתיים.</p>
    <Tabs defaultValue="whatsapp" dir="rtl">
      <TabsList className="grid h-12 w-full grid-cols-2"><TabsTrigger value="whatsapp" className="gap-2 text-base"><CampaignServiceIcon channel="whatsapp" />וואטסאפ</TabsTrigger><TabsTrigger value="facebook" className="gap-2 text-base"><CampaignServiceIcon channel="facebook" />פייסבוק</TabsTrigger></TabsList>
      <TabsContent value="whatsapp" className="pt-4"><WaGroupKeywordMonitor key={workspace} paused={paused} onPause={() => void update(true)} onResume={resume} /></TabsContent>
      <TabsContent value="facebook" className="pt-4"><FbKeywordMonitor key={workspace} paused={paused} /></TabsContent>
    </Tabs>
    <Dialog open={resumeOpen} onOpenChange={setResumeOpen}><DialogContent dir="rtl"><DialogHeader><DialogTitle>חידוש ניטור ופעילויות</DialogTitle><DialogDescription>חיפושי וואטסאפ פעילים חוזרים לנטר הודעות חדשות. חיפושי פייסבוק נשארים להרצה מפורשת. השליחות שכבר אישרת ימשיכו לפי התור והמגבלות, ושיחות שאושרו לטייס אוטומטי ישובו לטיפול בהודעות חדשות. לא משחזרים שליחות לא ודאיות.</DialogDescription></DialogHeader><label className="flex items-start gap-2"><Checkbox checked={confirmed} onCheckedChange={value => setConfirmed(value === true)} />אני מאשר חידוש פעילות בהתאם לאישורים הקיימים</label><DialogFooter className="flex-row justify-between"><Button variant="success" disabled={!confirmed || busy} onClick={() => void update(false)}>אישור וחידוש</Button><Button variant="outline" onClick={() => setResumeOpen(false)}>ביטול</Button></DialogFooter></DialogContent></Dialog>
  </section>;
}