-- A monitor may scan all the history the line keeps (scan_days 0), besides 1, 3 or 7 days.
ALTER TABLE public.wa_group_monitor_rules DROP CONSTRAINT IF EXISTS wa_group_monitor_rules_scan_days_check;
ALTER TABLE public.wa_group_monitor_rules ADD CONSTRAINT wa_group_monitor_rules_scan_days_check CHECK (scan_days IN (0, 1, 3, 7));
ALTER TABLE public.fb_monitor_rules DROP CONSTRAINT IF EXISTS fb_monitor_rules_scan_days_check;
ALTER TABLE public.fb_monitor_rules ADD CONSTRAINT fb_monitor_rules_scan_days_check CHECK (scan_days IN (0, 1, 3, 7));
