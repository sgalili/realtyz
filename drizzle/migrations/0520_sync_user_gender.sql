-- Keeps a user's gender identical between their profile and the client card of that user in a Super Admin CRM.
-- A change on either side is copied to the other at once, so every message to the user uses the right gender.
CREATE OR REPLACE FUNCTION public.toraff_phone_digits(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN d LIKE '0%' THEN '972' || substr(d, 2) ELSE d END
  FROM (SELECT regexp_replace(coalesce(p, ''), '\D', '', 'g') AS d) x
$$;

CREATE OR REPLACE FUNCTION public.sync_lead_gender_to_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d text := public.toraff_phone_digits(NEW.phone_number);
BEGIN
  IF pg_trigger_depth() > 1 OR NEW.gender IS NULL OR length(d) < 11 THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.gender IS NOT DISTINCT FROM OLD.gender AND NEW.phone_number IS NOT DISTINCT FROM OLD.phone_number THEN RETURN NEW; END IF;
  IF NOT public.has_role(NEW.workspace_owner_id, 'super_admin') THEN RETURN NEW; END IF;
  UPDATE public.profiles SET gender = NEW.gender
   WHERE public.toraff_phone_digits(phone) = d AND gender IS DISTINCT FROM NEW.gender;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_sync_lead_gender_to_profile ON public.leads;
CREATE TRIGGER trg_sync_lead_gender_to_profile AFTER INSERT OR UPDATE OF gender, phone_number ON public.leads
FOR EACH ROW EXECUTE FUNCTION public.sync_lead_gender_to_profile();

CREATE OR REPLACE FUNCTION public.sync_profile_gender_to_leads()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d text := public.toraff_phone_digits(NEW.phone);
BEGIN
  IF pg_trigger_depth() > 1 OR NEW.gender IS NULL OR length(d) < 11 THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.gender IS NOT DISTINCT FROM OLD.gender AND NEW.phone IS NOT DISTINCT FROM OLD.phone THEN RETURN NEW; END IF;
  UPDATE public.leads l SET gender = NEW.gender
   WHERE public.toraff_phone_digits(l.phone_number) = d AND l.gender IS DISTINCT FROM NEW.gender
     AND public.has_role(l.workspace_owner_id, 'super_admin');
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_sync_profile_gender_to_leads ON public.profiles;
CREATE TRIGGER trg_sync_profile_gender_to_leads AFTER INSERT OR UPDATE OF gender, phone ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.sync_profile_gender_to_leads();

-- One time alignment: a gender set on either side fills the side that has none.
UPDATE public.profiles p SET gender = l.gender
  FROM public.leads l
 WHERE p.gender IS NULL AND l.gender IS NOT NULL AND public.has_role(l.workspace_owner_id, 'super_admin')
   AND length(public.toraff_phone_digits(p.phone)) >= 11 AND public.toraff_phone_digits(p.phone) = public.toraff_phone_digits(l.phone_number);
UPDATE public.leads l SET gender = p.gender
  FROM public.profiles p
 WHERE l.gender IS NULL AND p.gender IS NOT NULL AND public.has_role(l.workspace_owner_id, 'super_admin')
   AND length(public.toraff_phone_digits(p.phone)) >= 11 AND public.toraff_phone_digits(p.phone) = public.toraff_phone_digits(l.phone_number);

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218220000_sync_user_gender') ON CONFLICT DO NOTHING;
