-- The account owner and the team are never clients of their own workspace.
-- A phone that belongs to the workspace owner or a team member is not saved as a lead,
-- and leads created that way earlier are removed.

CREATE OR REPLACE FUNCTION public.is_workspace_member_phone(_owner uuid, _phone text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 WITH k AS (SELECT right(regexp_replace(coalesce(_phone,''),'\D','','g'),9) AS key),
 members AS (
  SELECT _owner AS uid
  UNION SELECT user_id FROM public.workspace_memberships WHERE workspace_owner_id=_owner
 )
 SELECT length((SELECT key FROM k))=9 AND EXISTS(
  SELECT 1 FROM members m
  LEFT JOIN auth.users u ON u.id=m.uid
  LEFT JOIN public.profiles p ON p.id=m.uid
  WHERE right(regexp_replace(coalesce(u.phone,''),'\D','','g'),9)=(SELECT key FROM k)
     OR right(regexp_replace(coalesce(p.phone,''),'\D','','g'),9)=(SELECT key FROM k)
 ) $$;
REVOKE ALL ON FUNCTION public.is_workspace_member_phone(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_workspace_member_phone(uuid, text) TO service_role;

-- One time cleanup: leads in a workspace whose phone is the workspace owner's own phone.
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT id, workspace_owner_id, full_name, phone_number FROM public.leads
   WHERE coalesce(is_demo,false)=false AND phone_number IS NOT NULL
     AND EXISTS(SELECT 1 FROM auth.users u LEFT JOIN public.profiles p ON p.id=u.id WHERE u.id=leads.workspace_owner_id
       AND length(right(regexp_replace(leads.phone_number,'\D','','g'),9))=9
       AND right(regexp_replace(leads.phone_number,'\D','','g'),9) IN (right(regexp_replace(coalesce(u.phone,''),'\D','','g'),9), right(regexp_replace(coalesce(p.phone,''),'\D','','g'),9))) LOOP
  BEGIN
   DELETE FROM public.leads WHERE id=r.id;
   INSERT INTO public.audit_logs(actor_id, action, target_table, target_id, details)
   VALUES (r.workspace_owner_id, 'workspace_member_lead_removed', 'leads', r.id::text,
     jsonb_build_object('full_name', r.full_name, 'reason', 'phone of the account owner'));
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'member lead % not removed: %', r.id, SQLERRM; END;
 END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261222100000_owner_never_a_lead') ON CONFLICT DO NOTHING;
