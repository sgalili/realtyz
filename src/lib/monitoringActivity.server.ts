import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

export async function requireMonitoringRunning(client: SupabaseClient<Database>, workspace: string) {
  const { data, error } = await client.rpc('monitoring_activity_paused', { _ws: workspace });
  if (error || typeof data !== 'boolean') throw new Error('לא ניתן לבדוק את מצב הניטור כרגע');
  if (data) throw new Error('הפעילות מושהית. אפשר לחדש אותה באישור');
}