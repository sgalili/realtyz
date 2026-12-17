-- One time: the welcome gift (20 credits) for every existing account that never received it.
-- Safe to run again: an account that already has the gift (bonus pool or a "מתנת הצטרפות" entry) is skipped.
DO $$
DECLARE r record; _credits numeric; _ils numeric; _wallet uuid; _n integer := 0;
BEGIN
  SELECT coalesce((SELECT bonus_credits FROM public.signup_bonus_settings WHERE id = true), 20) INTO _credits;
  _ils := public.credits_to_ils(_credits);
  IF coalesce(_ils, 0) <= 0 THEN RETURN; END IF;
  FOR r IN
    SELECT p.id FROM public.profiles p
     WHERE coalesce(p.is_suspended, false) = false
       AND NOT EXISTS (SELECT 1 FROM public.credit_wallets w WHERE w.user_id = p.id AND (w.welcome_bonus_ils > 0 OR w.frozen))
       AND NOT EXISTS (SELECT 1 FROM public.credit_transactions t WHERE t.user_id = p.id AND t.note ILIKE '%מתנת הצטרפות%')
  LOOP
    BEGIN
      _wallet := public.ensure_credit_wallet(r.id);
      -- A wallet created just now already got the gift from its own trigger.
      IF EXISTS (SELECT 1 FROM public.credit_wallets w WHERE w.id = _wallet AND w.welcome_bonus_ils > 0) THEN _n := _n + 1; CONTINUE; END IF;
      PERFORM public.add_credit(r.id, _ils, 'manual_adjustment', NULL, _credits::text || ' קרדיטים מתנת הצטרפות');
      UPDATE public.credit_wallets SET welcome_bonus_ils = least(balance_ils, welcome_bonus_ils + _ils) WHERE id = _wallet;
      _n := _n + 1;
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'welcome backfill failed for %: %', r.id, SQLERRM;
    END;
  END LOOP;
  RAISE NOTICE 'welcome credits granted to % accounts', _n;
END $$;

DO $$ BEGIN
  IF to_regclass('public.deploy_migrations_applied') IS NOT NULL THEN
    INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261217200000_welcome_credits_backfill') ON CONFLICT DO NOTHING;
  END IF;
END $$;
