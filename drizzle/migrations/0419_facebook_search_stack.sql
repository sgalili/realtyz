ALTER TABLE public.fb_monitor_rules ADD COLUMN IF NOT EXISTS intent text NOT NULL DEFAULT 'any' CHECK (intent IN ('any','buy','rent','sell_private','recommendation')), ADD COLUMN IF NOT EXISTS scan_scope text NOT NULL DEFAULT 'groups' CHECK (scan_scope IN ('groups','page','both')), ADD COLUMN IF NOT EXISTS page_ids text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.fb_monitor_matches ADD COLUMN IF NOT EXISTS group_name text, ADD COLUMN IF NOT EXISTS post_title text, ADD COLUMN IF NOT EXISTS post_url text, ADD COLUMN IF NOT EXISTS thread_id text, ADD COLUMN IF NOT EXISTS lead_id uuid, ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'manual' CHECK (mode IN ('manual','autopilot','copilot')), ADD COLUMN IF NOT EXISTS next_step text, ADD COLUMN IF NOT EXISTS sequence_step integer NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS draft_version integer NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS last_error text, ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE public.fb_monitor_runs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_owner_id uuid NOT NULL, rule_id uuid REFERENCES public.fb_monitor_rules(id) ON DELETE CASCADE, requested_by uuid NOT NULL, rule_snapshot jsonb NOT NULL, targets jsonb NOT NULL, status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed','partial','failed')), found_count integer NOT NULL DEFAULT 0, error text, dispatch_token uuid NOT NULL DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz);
GRANT SELECT ON public.fb_monitor_runs TO authenticated; GRANT ALL ON public.fb_monitor_runs TO service_role;
ALTER TABLE public.fb_monitor_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "workspace read monitor runs" ON public.fb_monitor_runs FOR SELECT TO authenticated USING (public.ws_current_access(workspace_owner_id));
CREATE UNIQUE INDEX fb_monitor_one_active_run ON public.fb_monitor_runs(rule_id) WHERE status IN ('queued','running');
CREATE TABLE public.fb_monitor_outbox (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_owner_id uuid NOT NULL, match_id uuid NOT NULL REFERENCES public.fb_monitor_matches(id) ON DELETE CASCADE, requested_by uuid, request_key text NOT NULL, body text NOT NULL, draft_version integer NOT NULL, status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','failed','uncertain')), dispatch_token uuid NOT NULL DEFAULT gen_random_uuid(), error text, created_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz, UNIQUE (workspace_owner_id,request_key));
GRANT SELECT ON public.fb_monitor_outbox TO authenticated; GRANT ALL ON public.fb_monitor_outbox TO service_role;
ALTER TABLE public.fb_monitor_outbox ENABLE ROW LEVEL SECURITY;
CREATE POLICY "workspace read monitor outbox" ON public.fb_monitor_outbox FOR SELECT TO authenticated USING (public.ws_current_access(workspace_owner_id));
CREATE UNIQUE INDEX fb_monitor_one_inflight_reply ON public.fb_monitor_outbox(match_id) WHERE status IN ('queued','sending','uncertain');
CREATE TABLE public.fb_monitor_turns (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_owner_id uuid NOT NULL, match_id uuid NOT NULL REFERENCES public.fb_monitor_matches(id) ON DELETE CASCADE, external_id text NOT NULL, direction text NOT NULL CHECK (direction IN ('inbound','outbound')), content text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (match_id,external_id));
GRANT SELECT ON public.fb_monitor_turns TO authenticated; GRANT ALL ON public.fb_monitor_turns TO service_role;
ALTER TABLE public.fb_monitor_turns ENABLE ROW LEVEL SECURITY;
CREATE POLICY "workspace read monitor turns" ON public.fb_monitor_turns FOR SELECT TO authenticated USING (public.ws_current_access(workspace_owner_id));
COMMENT ON COLUMN public.fb_monitor_rules.auto_messenger IS 'DEPRECATED: per-match mode and explicit server-authorized outbox replace automatic rule sends';
REVOKE UPDATE ON public.fb_monitor_matches FROM authenticated;
CREATE OR REPLACE FUNCTION public.fb_monitor_claim_reply(_match uuid, _version integer, _body text, _key text, _actor uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m public.fb_monitor_matches; result uuid;
BEGIN
SELECT * INTO m FROM public.fb_monitor_matches WHERE id=_match FOR UPDATE;
IF NOT FOUND OR m.draft_version<>_version THEN RAISE EXCEPTION 'draft_changed'; END IF;
IF length(trim(_body))=0 OR length(_body)>4000 THEN RAISE EXCEPTION 'invalid_body'; END IF;
INSERT INTO public.fb_monitor_outbox(workspace_owner_id,match_id,requested_by,request_key,body,draft_version) VALUES(m.workspace_owner_id,m.id,_actor,_key,_body,_version) ON CONFLICT(workspace_owner_id,request_key) DO NOTHING RETURNING id INTO result;
IF result IS NULL THEN SELECT id INTO result FROM public.fb_monitor_outbox WHERE workspace_owner_id=m.workspace_owner_id AND request_key=_key; END IF;
RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.fb_monitor_claim_reply(uuid,integer,text,text,uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.fb_monitor_claim_reply(uuid,integer,text,text,uuid) TO service_role;