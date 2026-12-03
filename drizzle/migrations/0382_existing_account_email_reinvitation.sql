CREATE TABLE public.admin_email_reinvitation_sends (request_id uuid PRIMARY KEY, broker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, created_by uuid NOT NULL, status text NOT NULL CHECK(status IN ('sending','accepted','rejected','unknown')), message_id text, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.admin_email_reinvitation_sends TO authenticated;
GRANT ALL ON public.admin_email_reinvitation_sends TO service_role;
ALTER TABLE public.admin_email_reinvitation_sends ENABLE ROW LEVEL SECURITY;
CREATE POLICY super_admin_read ON public.admin_email_reinvitation_sends FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()),'super_admin')));
CREATE UNIQUE INDEX admin_email_reinvitation_unresolved ON public.admin_email_reinvitation_sends(broker_id) WHERE status IN ('sending','unknown');
CREATE FUNCTION public.claim_admin_email_reinvitation(_broker uuid,_request uuid,_actor uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.admin_broker_onboarding;
BEGIN
SELECT * INTO o FROM public.admin_broker_onboarding WHERE user_id=_broker FOR UPDATE;
IF NOT FOUND OR o.invitation_link_token<>_request OR o.invitation_restart_at IS NULL OR o.email_unsubscribed_at IS NOT NULL OR o.email_invited_at IS NOT NULL THEN RETURN false; END IF;
IF NOT public.has_role(_actor,'super_admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
INSERT INTO public.admin_email_reinvitation_sends(request_id,broker_id,created_by,status) VALUES(_request,_broker,_actor,'sending') ON CONFLICT DO NOTHING;
IF NOT FOUND THEN RETURN false; END IF;
UPDATE public.admin_broker_onboarding SET email_invited_at=now() WHERE user_id=_broker;
RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.claim_admin_email_reinvitation(uuid,uuid,uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_admin_email_reinvitation(uuid,uuid,uuid) TO service_role;
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('public.restart_broker_invitation(uuid,uuid)'::regprocedure);
 IF position('SELECT to_jsonb(f) INTO previous_followup' in definition)=0 THEN RAISE EXCEPTION 'restart preservation boundary missing'; END IF;
 definition:=replace(definition,'SELECT to_jsonb(f) INTO previous_followup','IF EXISTS(SELECT 1 FROM public.admin_email_reinvitation_sends WHERE broker_id=_broker AND status IN (''sending'',''unknown'')) THEN RAISE EXCEPTION ''outgoing_work_requires_review''; END IF; SELECT to_jsonb(f) INTO previous_followup');
 EXECUTE definition;
END $$;