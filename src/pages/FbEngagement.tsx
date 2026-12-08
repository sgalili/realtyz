import { FbKeywordMonitor } from '@/components/social/FbKeywordMonitor';
import { WaGroupKeywordMonitor } from '@/components/social/WaGroupKeywordMonitor';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';
export default function FbEngagement(){
 const workspace=useActiveWorkspaceOwnerId();const {user}=useAuth();const key=`${user?.id??'guest'}:${workspace??''}`;
 return <div className="space-y-6 p-4 md:p-6" dir="rtl"><Tabs defaultValue="facebook" dir="rtl"><TabsList><TabsTrigger value="facebook">פייסבוק</TabsTrigger><TabsTrigger value="whatsapp">וואטסאפ אישי</TabsTrigger></TabsList><TabsContent value="facebook"><FbKeywordMonitor key={key}/></TabsContent><TabsContent value="whatsapp"><WaGroupKeywordMonitor key={key}/></TabsContent></Tabs></div>;
}
