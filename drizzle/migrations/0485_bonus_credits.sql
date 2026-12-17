-- Bonus credits, apart from paid credits:
--  * a one-time welcome gift on signup (20 credits by default), kept until used;
--  * a daily bonus (5 credits by default) that resets every day and never accumulates.
-- Paid credits accumulate and never reset. Every charge keeps going through credit_wallets.balance_ils,
-- which stays the total spendable amount; the two bonus pools record how much of it is bonus, and a
-- charge always uses the daily bonus first, then the welcome gift, then paid credits.

-- The welcome gift amount stays in signup_bonus_settings (edited from the super admin billing screen).
ALTER TABLE public.signup_bonus_settings ALTER COLUMN bonus_credits SET DEFAULT 20;
INSERT INTO public.signup_bonus_settings(id, bonus_credits) VALUES (true, 20)
ON CONFLICT (id) DO UPDATE SET bonus_credits = 20, updated_at = now();

ALTER TABLE public.platform_system_settings
  ADD COLUMN IF NOT EXISTS daily_bonus_credits numeric NOT NULL DEFAULT 5 CHECK (daily_bonus_credits >= 0 AND daily_bonus_credits <= 100000);

ALTER TABLE public.credit_wallets
  ADD COLUMN IF NOT EXISTS welcome_bonus_ils numeric NOT NULL DEFAULT 0 CHECK (welcome_bonus_ils >= 0),
  ADD COLUMN IF NOT EXISTS daily_bonus_ils numeric NOT NULL DEFAULT 0 CHECK (daily_bonus_ils >= 0),
  ADD COLUMN IF NOT EXISTS daily_bonus_day date;

-- Spending eats the daily bonus first, then the welcome gift; top ups leave both untouched.
CREATE OR REPLACE FUNCTION public.consume_bonus_credits_first()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE _spent numeric; _from_daily numeric;
BEGIN
  IF coalesce(current_setting('app.bonus_reset', true), '') = 'on' THEN RETURN NEW; END IF;
  IF NEW.balance_ils < OLD.balance_ils THEN
    _spent := OLD.balance_ils - NEW.balance_ils;
    _from_daily := least(OLD.daily_bonus_ils, _spent);
    NEW.daily_bonus_ils := OLD.daily_bonus_ils - _from_daily;
    NEW.welcome_bonus_ils := greatest(0, OLD.welcome_bonus_ils - (_spent - _from_daily));
  END IF;
  -- The bonus pools can never exceed what is actually in the wallet.
  NEW.daily_bonus_ils := least(NEW.daily_bonus_ils, greatest(0, NEW.balance_ils));
  NEW.welcome_bonus_ils := least(NEW.welcome_bonus_ils, greatest(0, NEW.balance_ils - NEW.daily_bonus_ils));
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_consume_bonus_credits_first ON public.credit_wallets;
CREATE TRIGGER trg_consume_bonus_credits_first BEFORE UPDATE OF balance_ils ON public.credit_wallets
FOR EACH ROW EXECUTE FUNCTION public.consume_bonus_credits_first();

-- Resets the daily bonus to the configured amount once per Israel day. Unused daily bonus is replaced, not added.
CREATE OR REPLACE FUNCTION public.refresh_daily_bonus_for(_owner uuid)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _wallet uuid; w public.credit_wallets; _today date := (now() AT TIME ZONE 'Asia/Jerusalem')::date; _new numeric; _credits numeric;
BEGIN
  _wallet := public.ensure_credit_wallet(_owner);
  SELECT * INTO w FROM public.credit_wallets WHERE id = _wallet FOR UPDATE;
  IF w.frozen OR w.daily_bonus_day = _today THEN RETURN coalesce(w.daily_bonus_ils, 0); END IF;
  SELECT coalesce((SELECT daily_bonus_credits FROM public.platform_system_settings LIMIT 1), 5) INTO _credits;
  _new := public.credits_to_ils(_credits);
  PERFORM set_config('app.bonus_reset', 'on', true);
  UPDATE public.credit_wallets
     SET balance_ils = balance_ils - least(daily_bonus_ils, greatest(0, balance_ils)) + _new,
         daily_bonus_ils = _new,
         daily_bonus_day = _today,
         updated_at = now()
   WHERE id = _wallet;
  PERFORM set_config('app.bonus_reset', 'off', true);
  INSERT INTO public.credit_transactions (wallet_id, user_id, amount_ils, type, reference_id, note)
  VALUES (_wallet, _owner, _new, 'manual_adjustment', NULL, _credits::text || ' קרדיטי בונוס יומי (מתאפסים כל יום)');
  RETURN _new;
END; $$;
REVOKE ALL ON FUNCTION public.refresh_daily_bonus_for(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_daily_bonus_for(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.refresh_daily_bonus_all()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; _n integer := 0;
BEGIN
  FOR r IN SELECT user_id FROM public.credit_wallets WHERE NOT frozen LOOP
    BEGIN PERFORM public.refresh_daily_bonus_for(r.user_id); _n := _n + 1;
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'daily bonus failed for %: %', r.user_id, SQLERRM; END;
  END LOOP;
  RETURN _n;
END; $$;
REVOKE ALL ON FUNCTION public.refresh_daily_bonus_all() FROM PUBLIC, anon, authenticated;

-- New wallet: the welcome gift once, and today's bonus.
CREATE OR REPLACE FUNCTION public.grant_free_credits_on_new_wallet()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _credits numeric; _ils numeric;
BEGIN
  BEGIN
    SELECT coalesce((SELECT bonus_credits FROM public.signup_bonus_settings WHERE id = true), 20) INTO _credits;
    _ils := public.credits_to_ils(_credits);
    IF _ils > 0 THEN
      PERFORM public.add_credit(NEW.user_id, _ils, 'manual_adjustment', NULL, _credits::text || ' קרדיטים מתנת הצטרפות');
      UPDATE public.credit_wallets SET welcome_bonus_ils = _ils WHERE id = NEW.id;
    END IF;
    PERFORM public.refresh_daily_bonus_for(NEW.user_id);
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'bonus credit grant failed: %', SQLERRM; END;
  RETURN NEW;
END; $$;

-- The welcome gift is given once with the wallet; the old profile completion grant would give it twice.
CREATE OR REPLACE FUNCTION public.grant_completed_signup_bonus()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.grant_completed_signup_bonus() FROM PUBLIC, anon, authenticated;

-- The old monthly top up is replaced by the daily bonus: same entry point, new behaviour.
CREATE OR REPLACE FUNCTION public.claim_monthly_free_credits()
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _owner uuid := public.current_workspace_owner();
BEGIN
  IF auth.uid() IS NULL OR NOT public.ws_current_access(_owner) THEN RAISE EXCEPTION 'workspace_access_denied'; END IF;
  RETURN public.refresh_daily_bonus_for(_owner);
END; $$;

CREATE OR REPLACE FUNCTION public.get_my_wallet()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE _owner uuid := public.current_workspace_owner(); _wallet uuid; w public.credit_wallets;
BEGIN
  IF auth.uid() IS NULL OR NOT public.ws_current_access(_owner) THEN RAISE EXCEPTION 'workspace_access_denied'; END IF;
  PERFORM public.refresh_daily_bonus_for(_owner);
  _wallet := public.ensure_credit_wallet(_owner);
  SELECT * INTO w FROM public.credit_wallets WHERE id = _wallet;
  RETURN jsonb_build_object('wallet_id', w.id, 'balance_ils', w.balance_ils, 'frozen', w.frozen, 'locked_at', w.locked_at, 'lock_reason', w.lock_reason,
    'daily_bonus_ils', w.daily_bonus_ils, 'welcome_bonus_ils', w.welcome_bonus_ils,
    'paid_ils', greatest(0, w.balance_ils - w.daily_bonus_ils - w.welcome_bonus_ils));
END;
$function$;
REVOKE ALL ON FUNCTION public.get_my_wallet() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_wallet() TO authenticated;

-- Public amounts for the app's texts: the daily bonus and the welcome gift.
DROP FUNCTION IF EXISTS public.get_public_platform_settings();
CREATE FUNCTION public.get_public_platform_settings()
 RETURNS TABLE(platform_mode text, monthly_free_credits numeric, personal_wa_trial_days integer, daily_bonus_credits numeric, welcome_bonus_credits numeric)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT s.platform_mode::text, s.monthly_free_credits::numeric, s.personal_wa_trial_days, s.daily_bonus_credits::numeric,
         coalesce((SELECT b.bonus_credits FROM public.signup_bonus_settings b WHERE b.id = true), 20)::numeric
    FROM public.platform_system_settings s WHERE s.id = true
$function$;
GRANT EXECUTE ON FUNCTION public.get_public_platform_settings() TO anon, authenticated;

-- Schedules: no more monthly top up; the daily bonus resets right after midnight Israel time (21:05 UTC in winter).
SELECT cron.unschedule('monthly-free-credits') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'monthly-free-credits');
SELECT cron.unschedule('daily-bonus-credits') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-bonus-credits');
SELECT cron.schedule('daily-bonus-credits', '5 21,22 * * *', $$SELECT public.refresh_daily_bonus_all();$$);
