-- Campaign replies: table access for the site (service role) and read access for signed in users.
-- Without these grants the follow-up mode was not saved and drafts could not be read.
GRANT SELECT ON public.personal_wa_campaign_followups, public.personal_wa_campaign_replies TO authenticated;
GRANT ALL ON public.personal_wa_campaign_followups, public.personal_wa_campaign_replies TO service_role;
CREATE INDEX IF NOT EXISTS personal_wa_campaign_followups_workspace_idx ON public.personal_wa_campaign_followups (workspace_owner_id);
CREATE INDEX IF NOT EXISTS personal_wa_campaign_replies_status_idx ON public.personal_wa_campaign_replies (status, created_at);
