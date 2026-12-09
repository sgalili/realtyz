import { useEffect, useState } from 'react';
import { readEdgeError } from '@/lib/edgeError';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Calendar, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { OAUTH_AUTHORIZE_URLS, OAUTH_SCOPES } from '@/lib/socialAutomationService';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';

const PLATFORM = 'google_calendar';

export function GoogleCalendarConnectCard() {
  const workspaceOwnerId = useActiveWorkspaceOwnerId();
  const { data, refetch, error, isFetching } = useQuery({
    queryKey: ['google-calendar-conn', workspaceOwnerId],
    enabled: !!workspaceOwnerId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('social_connections')
        .select('id, is_connected, credentials, last_test_message')
        .eq('platform', PLATFORM)
        .eq('workspace_owner_id', workspaceOwnerId as string)
        .order('is_connected', { ascending: false })
        .limit(1);
      if (error) throw error;
      return (data ?? [])[0] ?? null;
    },
  });

  const identity = (data?.credentials as any)?.verified_identity;
  const connected = !!data?.is_connected;

  useEffect(() => {
    const handler = async (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      const m = ev.data;
      if (!m || m.type !== 'realtyz-oauth-callback') return;
      if (!String(m.state || '').startsWith(`${PLATFORM}:`)) return;
      if (m.error) { toast.error('החיבור ליומן בוטל', { description: m.errorDescription || m.error }); return; }
      const tId = toast.loading('מחבר את יומן גוגל');
      try {
        const { data: resp, error } = await supabase.functions.invoke('google-oauth-exchange', {
          body: { platform: PLATFORM, code: m.code, redirect_uri: `${window.location.origin}/oauth/callback` },
        });
        if (error) {
          const real = await readEdgeError(error, 'Failed');
          console.error('[google-calendar] exchange transport error', real);
          throw new Error(real);
        }
        if (!resp?.ok) {
          console.error('[google-calendar] exchange rejected', { code: resp?.code, stage: resp?.stage, error: resp?.error });
          throw new Error(resp?.error || 'Failed');
        }
        toast.success('יומן גוגל חובר', { id: tId, description: resp.identity?.email });
        await refetch();
      } catch (e: any) {
        toast.error('החיבור ליומן נכשל', { id: tId, description: e?.message });
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [refetch]);

  function connect() {
    // Use shared Google OAuth app (server-side fallback) — no client_id needed in browser
    // We still need to launch the popup. Try to get client_id from platform_oauth_apps via a small RPC-less query.
    (async () => {
      const { data: shared } = await supabase
        .from('platform_oauth_apps')
        .select('client_id')
        .eq('platform', 'google')
        .maybeSingle();
      const clientId = shared?.client_id;
      if (!clientId) {
        toast.error('Google OAuth not configured', { description: 'Ask the workspace admin to set the shared Google OAuth app.' });
        return;
      }
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: `${window.location.origin}/oauth/callback`,
        response_type: 'code',
        scope: OAUTH_SCOPES[PLATFORM].join(' '),
        access_type: 'offline',
        prompt: 'consent select_account',
        include_granted_scopes: 'true',
        state: `${PLATFORM}:${crypto.randomUUID()}`,
      });
      const url = `${OAUTH_AUTHORIZE_URLS[PLATFORM]}?${params}`;
      const w = 520, h = 640;
      window.open(url, 'realtyz-cal-oauth', `width=${w},height=${h}`);
    })();
  }

  return (
    <Card className="space-y-3 p-4" dir="rtl">
      <div className="flex items-center gap-2">
        <Calendar className="h-4 w-4 text-primary" />
        <h3 className="text-sm font-semibold">יומן גוגל</h3>
        {connected && <Badge variant="outline" className="text-[10px]"><CheckCircle2 className="me-1 h-3 w-3 text-success" />מחובר</Badge>}
      </div>
      {connected ? (
        <p className="text-xs text-muted-foreground">
          {identity?.email} · יומן: {identity?.calendar_summary || 'ראשי'} ({identity?.timezone})
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          חברו את יומן גוגל כדי לפרסם משימות וסיורים ולקבל הצעות למועדים פנויים.
        </p>
      )}
      {error ? <div className="flex items-center justify-between gap-3 text-sm text-destructive" role="alert"><span>בדיקת החיבור נכשלה</span><Button type="button" size="sm" variant="outline" disabled={isFetching} onClick={() => void refetch()}>ניסיון חוזר</Button></div> : <Button size="sm" onClick={connect} variant={connected ? 'outline' : 'default'}>
        {connected ? 'חיבור מחדש' : 'התחבר ליומן גוגל'}
      </Button>}
    </Card>
  );
}
