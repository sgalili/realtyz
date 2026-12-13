DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='public.grow_payment_orders'::regclass AND contype='c' AND pg_get_constraintdef(oid) ILIKE '%personal_whatsapp%' LOOP
    EXECUTE format('ALTER TABLE public.grow_payment_orders DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.grow_payment_orders ADD CONSTRAINT grow_payment_orders_purpose_check
  CHECK (purpose = ANY (ARRAY['subscription','wallet_topup','developer_subscription','quick_charge','personal_whatsapp','personal_whatsapp_grant']));

ALTER TABLE public.grow_payment_orders ADD CONSTRAINT grow_payment_orders_purpose_shape_check CHECK (
  (purpose = 'subscription' AND amount_ils = 6500 AND plan_code IS NULL)
  OR (purpose = 'wallet_topup' AND amount_ils > 0 AND amount_ils <= 10000 AND amount_ils = round(amount_ils, 2) AND workspace_owner_id IS NOT NULL AND plan_code IS NULL)
  OR (purpose = 'developer_subscription' AND plan_code = 'developer_monthly' AND base_amount_ils = 9500 AND vat_amount_ils = 1710 AND amount_ils = 11210 AND duration_days = 30 AND workspace_owner_id IS NOT NULL AND terms_accepted_at IS NOT NULL)
  OR (purpose = 'quick_charge' AND amount_ils >= 1 AND amount_ils <= 100000 AND amount_ils = round(amount_ils, 2) AND plan_code IS NULL)
  OR (purpose = 'personal_whatsapp' AND plan_code = 'personal_whatsapp_monthly' AND amount_ils = 59 AND duration_days = 30 AND workspace_owner_id IS NOT NULL AND card_mandate)
  OR (purpose = 'personal_whatsapp_grant' AND plan_code = 'personal_whatsapp_monthly' AND amount_ils = 0 AND workspace_owner_id IS NOT NULL AND NOT card_mandate AND transaction_id IS NULL AND payment_url IS NULL)
);