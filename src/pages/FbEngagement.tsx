import { MonitoringIntervention } from '@/components/campaigns/MonitoringIntervention';

/** Same monitoring surface as /monitoring, opened on the Facebook tab. */
export default function FbEngagement(){
 return <div className="p-4 md:p-6" dir="rtl"><MonitoringIntervention defaultTab="facebook" /></div>;
}
