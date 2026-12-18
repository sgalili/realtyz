-- Homely is per workspace: one account per workspace, only what its own user
-- entered. Removes the shared office (agency 9095) credentials and the sample
-- Webtiv feed GUIDs that were seeded into workspaces that do not own them.
-- The workspace that really owns agency 9095 (not a super admin) keeps its row.

WITH stray AS (
  SELECT c.user_id
  FROM public.homely_broker_credentials c
  WHERE c.homely_agency = '9095'
    AND public.has_role(c.user_id, 'super_admin'::app_role)
)
UPDATE public.user_api_keys k
SET homely_api_key = NULL, updated_at = now()
WHERE k.user_id IN (SELECT user_id FROM stray);

DELETE FROM public.homely_broker_credentials c
WHERE c.homely_agency = '9095'
  AND public.has_role(c.user_id, 'super_admin'::app_role);

-- Sample GUIDs only stay with the workspace that owns agency 9095.
DELETE FROM public.webtiv_sync_state s
WHERE (s.buyers_guid = 'b6bb7f44-571b-4551-8de9-e075b8a89128' OR s.sellers_guid = '32dc79a4-88ba-49a4-816e-f1fc43024c2f')
  AND NOT EXISTS (
    SELECT 1 FROM public.homely_broker_credentials c
    WHERE c.user_id = s.user_id AND c.homely_agency = '9095'
  );

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261218180000_homely_workspace_isolation') ON CONFLICT DO NOTHING;
