import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { readPersonalWaReplyPermissions, savePersonalWaReplyIdentity } from '@/lib/personalWaReplyPermissions.functions';

/** The same reply identity used by personal WhatsApp automation, without changing its mode or consent. */
export function PersonalWaReplyIdentityField({ workspaceId, instance: selectedInstance }: { workspaceId: string; instance?: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const read = useServerFn(readPersonalWaReplyPermissions);
  const save = useServerFn(savePersonalWaReplyIdentity);
  const ownWorkspace = !!user?.id && user.id === workspaceId;
  const connection = useQuery({
    queryKey: ['personal-wa-reply-connection', workspaceId],
    enabled: ownWorkspace && !selectedInstance,
    queryFn: async () => {
      const { data, error } = await supabase.from('workspace_whatsapp_settings').select('green_api_instance_id,qr_status').eq('workspace_owner_id', workspaceId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const instance = selectedInstance ?? (connection.data?.qr_status === 'connected' ? connection.data.green_api_instance_id : null);
  const permissionsKey = ['personal-wa-reply-permissions', workspaceId, instance];
  const permissions = useQuery({
    queryKey: permissionsKey,
    enabled: !!instance,
    queryFn: () => read({ data: { workspace: workspaceId, instance: instance as string } }),
  });
  if (!ownWorkspace || !instance) return null;
  return <div className="mt-4 space-y-2 border-t border-border pt-4">
    <Label className="text-base font-semibold">מענה בשם מי</Label>
    {permissions.isPending ? <p role="status" className="flex items-center gap-2 text-base text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />טוען את זהות המענה</p> : permissions.isError ? <p role="alert" className="text-base text-destructive">לא ניתן לטעון את זהות המענה</p> : <Select dir="rtl" value={permissions.data?.identity ?? 'rita'} onValueChange={value => {
      const identity = value === 'self' ? 'self' : 'rita';
      void save({ data: { workspace: workspaceId, instance, identity } }).then(saved => {
        queryClient.setQueryData(permissionsKey, saved);
        toast.success('זהות המענה נשמרה');
      }).catch(error => toast.error(error instanceof Error ? error.message : 'שמירת זהות המענה נכשלה'));
    }}>
      <SelectTrigger aria-label="מענה בשם מי" className="text-base"><SelectValue /></SelectTrigger>
      <SelectContent dir="rtl"><SelectItem value="self">בשמי</SelectItem><SelectItem value="rita">בשם ריטה</SelectItem></SelectContent>
    </Select>}
  </div>;
}
