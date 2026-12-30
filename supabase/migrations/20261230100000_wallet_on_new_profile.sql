-- Every account gets its wallet the moment its profile exists (imported brokers included), so the
-- welcome gift (20 credits) and the daily 5 credits are there before the first sign in.
CREATE OR REPLACE FUNCTION public.ensure_wallet_on_new_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  BEGIN
    IF EXISTS (SELECT 1 FROM auth.users WHERE id = NEW.id) THEN PERFORM public.ensure_credit_wallet(NEW.id); END IF;
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'wallet for new profile failed: %', SQLERRM; END;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.ensure_wallet_on_new_profile() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_wallet_on_new_profile ON public.profiles;
CREATE TRIGGER trg_wallet_on_new_profile AFTER INSERT ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.ensure_wallet_on_new_profile();

-- Accounts that still have none get theirs now.
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT p.id FROM public.profiles p JOIN auth.users u ON u.id = p.id LEFT JOIN public.credit_wallets w ON w.user_id = p.id WHERE w.id IS NULL LOOP
    BEGIN PERFORM public.ensure_credit_wallet(r.id); EXCEPTION WHEN OTHERS THEN RAISE WARNING 'wallet backfill failed for %: %', r.id, SQLERRM; END;
  END LOOP;
END $$;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261230100000_wallet_on_new_profile') ON CONFLICT DO NOTHING;
