-- One time: accounts kept the old "20 free credits a month" on top of the 20 credit welcome gift, so they showed 40.
-- Only the unused part of those old free grants is removed. The welcome gift, today's daily bonus and paid credits stay.
DO $$
DECLARE r record; _excess numeric; _n integer := 0;
BEGIN
  IF EXISTS (SELECT 1 FROM public.deploy_migrations_applied WHERE name = '20261218100000_remove_old_free_credits') THEN RETURN; END IF;
  FOR r IN
    SELECT w.id AS wallet_id, w.user_id, w.balance_ils, w.welcome_bonus_ils, w.daily_bonus_ils,
           (SELECT coalesce(sum(t.amount_ils), 0) FROM public.credit_transactions t
             WHERE t.user_id = w.user_id AND t.amount_ils > 0 AND t.type = 'manual_adjustment' AND t.note LIKE '%קרדיטים חינם לחודש%') AS old_free
      FROM public.credit_wallets w
     WHERE NOT coalesce(w.frozen, false)
  LOOP
    _excess := least(greatest(0, r.balance_ils - r.welcome_bonus_ils - r.daily_bonus_ils), r.old_free);
    IF _excess <= 0 THEN CONTINUE; END IF;
    PERFORM set_config('app.bonus_reset', 'on', true);
    UPDATE public.credit_wallets SET balance_ils = balance_ils - _excess, updated_at = now() WHERE id = r.wallet_id;
    PERFORM set_config('app.bonus_reset', 'off', true);
    INSERT INTO public.credit_transactions (wallet_id, user_id, amount_ils, type, reference_id, note)
    VALUES (r.wallet_id, r.user_id, -_excess, 'manual_adjustment', NULL, 'הסרת קרדיטים חינם מהמבצע הקודם; נשארת מתנת הצטרפות של 20 קרדיטים');
    _n := _n + 1;
  END LOOP;
  RAISE NOTICE 'old free credits removed from % wallets', _n;
END $$;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218100000_remove_old_free_credits') ON CONFLICT DO NOTHING;
