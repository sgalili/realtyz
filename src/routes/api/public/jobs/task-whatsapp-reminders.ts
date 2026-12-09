import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';
import { buildTaskWhatsappReminder } from '@/lib/taskWhatsappReminder';

type ClaimedReminder = {
  task_id: string;
  recipient: 'client' | 'owner';
  recipient_name: string | null;
  lead_name: string | null;
  phone: string;
  title: string;
  scheduled_for: string;
  tenant_id: string;
  error?: string;
};

export const Route = createFileRoute('/api/public/jobs/task-whatsapp-reminders')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;

        const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
        const admin = supabaseAdmin as any;
        const now = new Date();
        const upper = new Date(now.getTime() + 5 * 60_000).toISOString();
        const lower = new Date(now.getTime() - 60 * 60_000).toISOString();
        const { data: candidates, error } = await admin
          .from('scheduled_items')
          .select('id')
          .eq('item_type', 'task')
          .in('status', ['pending', 'open', 'scheduled'])
          .in('metadata->>whatsapp_reminder_recipient', ['client', 'owner'])
          .gte('scheduled_for', lower)
          .lte('scheduled_for', upper)
          .order('scheduled_for', { ascending: true })
          .limit(6);
        if (error) return Response.json({ success: false, error: 'reminder_read_failed' }, { status: 500 });

        const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY'];
        const appUrl = process.env['SUPABASE_URL'];
        if (!serviceKey || !appUrl) return Response.json({ success: false, error: 'send_configuration_missing' }, { status: 500 });

        const worker = crypto.randomUUID();
        const results = await Promise.all((candidates ?? []).map(async (candidate: { id: string }) => {
          const { data: claim, error: claimError } = await admin.rpc('claim_task_whatsapp_reminder', { _task: candidate.id, _worker: worker });
          if (claimError) return { status: 'claim_failed' };
          const reminder = claim as ClaimedReminder | null;
          if (!reminder) return { status: 'skipped' };
          if (reminder.error) return { status: reminder.error };

          let status = 'review_required';
          let messageId: string | null = null;
          try {
            const response = await fetch(`${appUrl}/functions/v1/send-whatsapp`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                phone_number: reminder.phone,
                message: buildTaskWhatsappReminder({
                  recipient: reminder.recipient,
                  recipientName: reminder.recipient_name,
                  leadName: reminder.lead_name,
                  title: reminder.title,
                  scheduledFor: reminder.scheduled_for,
                }),
                tenant_id: reminder.tenant_id,
                force_official: true,
              }),
              signal: AbortSignal.timeout(15_000),
            });
            const raw = await response.text();
            let body: { success?: boolean; message_id?: string } = {};
            try { body = JSON.parse(raw) as typeof body; } catch { body = {}; }
            if (response.ok && body.success === true && body.message_id) {
              status = 'accepted';
              messageId = body.message_id;
            }
          } catch {
            status = 'review_required';
          }

          const { error: finishError } = await admin.rpc('finish_task_whatsapp_reminder', {
            _task: reminder.task_id,
            _status: status,
            _message_id: messageId,
          });
          return { status: finishError ? 'finish_failed' : status };
        }));

        return Response.json({
          success: true,
          accepted: results.filter(result => result.status === 'accepted').length,
          review_required: results.filter(result => result.status === 'review_required' || result.status === 'finish_failed').length,
          skipped: results.filter(result => result.status === 'skipped').length,
        });
      },
    },
  },
});
