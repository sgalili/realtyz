-- Invoice documents issued by Grow for each paid order, shown in the customer's wallet.
ALTER TABLE public.grow_payment_orders ADD COLUMN IF NOT EXISTS invoice_url text;
ALTER TABLE public.grow_payment_orders ADD COLUMN IF NOT EXISTS invoice_number text;
ALTER TABLE public.grow_payment_orders ADD COLUMN IF NOT EXISTS auto_topup boolean NOT NULL DEFAULT false;

-- Opt-in automatic wallet top-up from the saved Grow card. Off until the customer turns it on.
CREATE TABLE IF NOT EXISTS public.wallet_auto_topup (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  amount_ils numeric(10,2) NOT NULL DEFAULT 100 CHECK (amount_ils >= 20 AND amount_ils <= 2500),
  threshold_ils numeric(10,2) NOT NULL DEFAULT 2.5 CHECK (threshold_ils >= 0 AND threshold_ils <= 100),
  consent_at timestamptz,
  last_attempt_at timestamptz,
  last_status text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.wallet_auto_topup ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wallet_auto_topup_select_own ON public.wallet_auto_topup;
CREATE POLICY wallet_auto_topup_select_own ON public.wallet_auto_topup FOR SELECT TO authenticated USING (user_id = auth.uid());

-- The customer changes only the switch and the amount; attempts and statuses are written by the server.
CREATE OR REPLACE FUNCTION public.save_wallet_auto_topup(_enabled boolean, _amount_ils numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  IF _amount_ils < 20 OR _amount_ils > 2500 THEN RAISE EXCEPTION 'invalid_amount'; END IF;
  IF _enabled AND NOT EXISTS (SELECT 1 FROM public.grow_saved_cards WHERE workspace_owner_id = auth.uid() AND revoked_at IS NULL) THEN
    RAISE EXCEPTION 'no_saved_card';
  END IF;
  INSERT INTO public.wallet_auto_topup(user_id, enabled, amount_ils, consent_at, updated_at)
  VALUES (auth.uid(), _enabled, _amount_ils, CASE WHEN _enabled THEN now() END, now())
  ON CONFLICT (user_id) DO UPDATE SET enabled = EXCLUDED.enabled, amount_ils = EXCLUDED.amount_ils,
    consent_at = CASE WHEN EXCLUDED.enabled THEN now() ELSE public.wallet_auto_topup.consent_at END, updated_at = now();
END $$;
REVOKE ALL ON FUNCTION public.save_wallet_auto_topup(boolean, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_wallet_auto_topup(boolean, numeric) TO authenticated;

-- Paid orders of the signed in customer with their invoice, for the wallet history.
CREATE OR REPLACE FUNCTION public.get_my_payment_invoices()
RETURNS TABLE(order_id uuid, paid_at timestamptz, amount_ils numeric, title text, invoice_url text, invoice_number text, auto_topup boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT o.id, o.paid_at, o.amount_ils, o.title, o.invoice_url, o.invoice_number, o.auto_topup
  FROM public.grow_payment_orders o
  WHERE o.user_id = auth.uid() AND o.status = 'paid' AND o.environment = 'live'
  ORDER BY o.paid_at DESC NULLS LAST LIMIT 300
$$;
REVOKE ALL ON FUNCTION public.get_my_payment_invoices() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_my_payment_invoices() TO authenticated;

-- Revoking the card mandate also turns automatic top-up off.
CREATE OR REPLACE FUNCTION public.wallet_auto_topup_off_on_revoke()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL THEN
    UPDATE public.wallet_auto_topup SET enabled = false, last_status = 'card_revoked', updated_at = now() WHERE user_id = NEW.workspace_owner_id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS wallet_auto_topup_off_on_revoke ON public.grow_saved_cards;
CREATE TRIGGER wallet_auto_topup_off_on_revoke AFTER UPDATE OF revoked_at ON public.grow_saved_cards FOR EACH ROW EXECUTE FUNCTION public.wallet_auto_topup_off_on_revoke();

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218150000_wallet_auto_topup_invoices') ON CONFLICT DO NOTHING;
