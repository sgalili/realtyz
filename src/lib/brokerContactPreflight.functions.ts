import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { brokerContactPreflightSchema } from './brokerContactPreflight';

export const getBrokerContactPreflight = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // The RPC checks the caller's actual user_roles row before projecting private data.
    const result = await context.supabase.rpc('broker_contact_discovery_preflight');
    if (result.error) throw new Error('לא ניתן לקרוא את דוח האיתור. נדרשת הרשאת סופר אדמין');
    return brokerContactPreflightSchema.parse(result.data);
  });