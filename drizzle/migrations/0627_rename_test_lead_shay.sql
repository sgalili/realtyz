-- At the owner's request: the client card for 054-6811841 in this one workspace is named שי גלילי.
UPDATE public.leads SET full_name = 'שי גלילי'
WHERE id = '01884171-3ee2-42de-af90-0299d69e8928' AND workspace_owner_id = '476f8cdf-6db3-4671-b702-d1304a48b7ef';

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261223100000_rename_test_lead_shay') ON CONFLICT DO NOTHING;
