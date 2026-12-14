-- Each monitor keeps its own scan window and handling, editable while it runs.
ALTER TABLE public.wa_group_monitor_rules ADD COLUMN IF NOT EXISTS scan_days smallint NOT NULL DEFAULT 1 CHECK (scan_days IN (1, 3, 7));
ALTER TABLE public.wa_group_monitor_rules ADD COLUMN IF NOT EXISTS treatment text NOT NULL DEFAULT 'alert' CHECK (treatment IN ('alert', 'self', 'copilot', 'copilot_rita', 'autopilot'));
ALTER TABLE public.fb_monitor_rules ADD COLUMN IF NOT EXISTS scan_days smallint NOT NULL DEFAULT 1 CHECK (scan_days IN (1, 3, 7));
ALTER TABLE public.fb_monitor_rules ADD COLUMN IF NOT EXISTS treatment text NOT NULL DEFAULT 'alert' CHECK (treatment IN ('alert', 'self', 'copilot', 'copilot_rita', 'autopilot'));
