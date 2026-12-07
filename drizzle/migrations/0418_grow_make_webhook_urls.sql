ALTER TABLE public.grow_payment_settings
  ADD COLUMN IF NOT EXISTS make_webhook_url_sandbox text,
  ADD COLUMN IF NOT EXISTS make_webhook_url_live text;
ALTER TABLE public.grow_payment_settings
  ADD CONSTRAINT grow_make_url_sandbox_https CHECK (make_webhook_url_sandbox IS NULL OR make_webhook_url_sandbox ~ '^https://hook\.([a-z0-9-]+\.)?(make\.com|integromat\.com)/'),
  ADD CONSTRAINT grow_make_url_live_https CHECK (make_webhook_url_live IS NULL OR make_webhook_url_live ~ '^https://hook\.([a-z0-9-]+\.)?(make\.com|integromat\.com)/');