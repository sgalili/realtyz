-- The official TORAFF number and the personal number work side by side.
-- default_sender only picks which number sends regular messages from the system; personal features keep working either way.
ALTER TABLE public.workspace_whatsapp_settings ADD COLUMN IF NOT EXISTS default_sender text CHECK (default_sender IN ('official_meta', 'qr_session'));
