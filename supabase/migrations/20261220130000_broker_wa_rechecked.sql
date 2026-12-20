-- Brokers whose WhatsApp number was confirmed by a second Yad2 chat check (latest checked result per broker is a match).
-- Super Admin only; returns ids alone, for the invitation stack to count how many waiting brokers are verified.
CREATE OR REPLACE FUNCTION public.super_admin_broker_wa_rechecked()
RETURNS TABLE(broker_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT l.broker_id FROM (
   SELECT DISTINCT ON (s.broker_id) s.broker_id, s.result
   FROM public.broker_wa_audit_samples s
   WHERE s.result IS NOT NULL
   ORDER BY s.broker_id, s.checked_at DESC NULLS LAST, s.created_at DESC
 ) l WHERE l.result = 'match';
END $$;
REVOKE ALL ON FUNCTION public.super_admin_broker_wa_rechecked() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_broker_wa_rechecked() TO authenticated;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220130000_broker_wa_rechecked') ON CONFLICT DO NOTHING;
