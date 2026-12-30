-- Per action charges (in-app voice talks, phone calls, buyer scans, match rounds) were refused by the type check, so wallets were never charged.
ALTER TABLE public.credit_transactions DROP CONSTRAINT IF EXISTS credit_transactions_type_check;
ALTER TABLE public.credit_transactions ADD CONSTRAINT credit_transactions_type_check CHECK (type = ANY (ARRAY[
  'launch_bonus','referral_reward','manual_adjustment','usage_deduction','topup','affiliate_lead_charge','affiliate_lead_reward',
  'dispute_refund','dispute_clawback','closing_commission_payout','action_charge'
]::text[]));

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261230130000_action_charge_type') ON CONFLICT DO NOTHING;
