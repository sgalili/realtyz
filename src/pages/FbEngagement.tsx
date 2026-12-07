import { FbKeywordMonitor } from '@/components/social/FbKeywordMonitor';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';
export default function FbEngagement(){
 const workspace=useActiveWorkspaceOwnerId();const {user}=useAuth();
 return <div className="space-y-6 p-4 md:p-6" dir="rtl"><FbKeywordMonitor key={`${user?.id??'guest'}:${workspace??''}`}/></div>;
}
