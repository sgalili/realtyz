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
import { readWaGroupMonitor } from '@/lib/waGroupMonitor.functions';
import { readMonitorStack } from '@/lib/fbMonitor.functions';
import { hasActiveMonitoring } from '@/lib/monitoringPresentation';

export function MonitoringIntervention() {
  const workspace = useActiveWorkspaceOwnerId();
  const client = useQueryClient();
  const read = useServerFn(readMonitoringActivity);
  const control = useServerFn(controlMonitoringActivity);
  const readWa = useServerFn(readWaGroupMonitor);
  const readFb = useServerFn(readMonitorStack);
  const [resumeOpen, setResumeOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const activity = useQuery({ queryKey: ['monitoring-activity', workspace], enabled: !!workspace, refetchInterval: 10000,
    queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); return read({ data: { workspace } }); } });
  const paused = activity.data?.paused ?? true;
  const wa = useQuery({ queryKey: ['wa-group-monitor', workspace], enabled: !!workspace, refetchInterval: 15000, queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); return readWa({ data: { workspace } }); } });
  const fb = useQuery({ queryKey: ['fb-monitor-stack', workspace, 100], enabled: !!workspace, refetchInterval: 15000, queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); return readFb({ data: { workspace, limit: 100 } }); } });
  const active = hasActiveMonitoring(paused || !!wa.data?.paused, wa.data?.rules ?? [], fb.data?.rules ?? []);
  const savedEnabled = (wa.data?.rules ?? []).some(rule => rule.enabled && !!rule.event_activation_at) || (fb.data?.rules ?? []).some(rule => rule.enabled);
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
  return <section dir="rtl" className="mx-auto w-full max-w-3xl space-y-7 pb-28">
    <div className="flex items-center justify-between gap-3">
      <div>{active ? <Button variant="outline" size="sm" disabled={busy || !activity.data} onClick={() => void update(true)}><Pause />עצירת ניטור</Button> : savedEnabled && paused ? <Button variant="outline" size="sm" disabled={busy || !activity.data} onClick={resume}><Play />חידוש ניטור</Button> : null}</div>
      <Button asChild variant="ghost" size="icon"><Link to="/campaigns" search={{ tab: 'create' }} aria-label="חזרה לערוצי ההפצה"><ArrowLeft /></Link></Button>
    </div>
    {activity.isError && <p role="alert" className="text-destructive">לא ניתן לבדוק את מצב הפעילות. <Button variant="link" onClick={() => void activity.refetch()}>בדיקה חוזרת</Button></p>}
    <Tabs defaultValue="whatsapp" dir="rtl">
      <TabsList className="grid h-14 w-full grid-cols-2"><TabsTrigger value="whatsapp" className="h-12 gap-2 text-lg"><CampaignServiceIcon channel="whatsapp" />וואטסאפ</TabsTrigger><TabsTrigger value="facebook" className="h-12 gap-2 text-lg"><CampaignServiceIcon channel="facebook" />פייסבוק</TabsTrigger></TabsList>
      <TabsContent value="whatsapp" className="pt-8"><WaGroupKeywordMonitor key={workspace} paused={paused} /></TabsContent>
      <TabsContent value="facebook" className="pt-8"><FbKeywordMonitor key={workspace} paused={paused} /></TabsContent>
    </Tabs>
    <Dialog open={resumeOpen} onOpenChange={setResumeOpen}><DialogContent dir="rtl"><DialogHeader><DialogTitle>חידוש ניטור ופעילויות</DialogTitle><DialogDescription>חיפושי וואטסאפ פעילים חוזרים לנטר הודעות חדשות. חיפושי פייסבוק נשארים להרצה מפורשת. השליחות שכבר אישרת ימשיכו לפי התור והמגבלות, ושיחות שאושרו לטייס אוטומטי ישובו לטיפול בהודעות חדשות. לא משחזרים שליחות לא ודאיות.</DialogDescription></DialogHeader><label className="flex items-start gap-2"><Checkbox checked={confirmed} onCheckedChange={value => setConfirmed(value === true)} />אני מאשר חידוש פעילות בהתאם לאישורים הקיימים</label><DialogFooter className="flex-row justify-between"><Button variant="success" disabled={!confirmed || busy} onClick={() => void update(false)}>אישור וחידוש</Button><Button variant="outline" onClick={() => setResumeOpen(false)}>ביטול</Button></DialogFooter></DialogContent></Dialog>
  </section>;
}