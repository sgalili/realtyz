-- At the platform owner's request: his two user accounts named "שי גלילי" become one.
-- The account with the properties stays; the empty one (no properties, not a Super Admin) is folded into it and removed.
-- Strict guards: exactly two such accounts, otherwise nothing changes.
DO $$
DECLARE keep uuid; dup uuid; n int; keep_listings int; dup_listings int; dup_phone text; dup_name_phone text; moved int := 0;
BEGIN
 SELECT count(*) INTO n FROM public.profiles WHERE btrim(full_name) = 'שי גלילי';
 IF n <> 2 THEN RAISE NOTICE 'merge_shay: % accounts, nothing changed', n; RETURN; END IF;

 SELECT p.id, (SELECT count(*) FROM public.listings l WHERE coalesce(l.workspace_owner_id, l.user_id) = p.id) INTO keep, keep_listings
  FROM public.profiles p WHERE btrim(p.full_name) = 'שי גלילי'
  ORDER BY (SELECT count(*) FROM public.listings l WHERE coalesce(l.workspace_owner_id, l.user_id) = p.id) DESC, p.created_at LIMIT 1;
 SELECT p.id, (SELECT count(*) FROM public.listings l WHERE coalesce(l.workspace_owner_id, l.user_id) = p.id) INTO dup, dup_listings
  FROM public.profiles p WHERE btrim(p.full_name) = 'שי גלילי' AND p.id <> keep;

 IF keep_listings = 0 OR dup_listings > 0 OR EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = dup AND role = 'super_admin') THEN
  RAISE NOTICE 'merge_shay: guard stopped (keep %, dup %)', keep_listings, dup_listings; RETURN;
 END IF;

 -- Clients saved in the empty account move to the kept one, unless the same number is already there.
 UPDATE public.leads d SET workspace_owner_id = keep
  WHERE d.workspace_owner_id = dup
    AND NOT EXISTS(SELECT 1 FROM public.leads k WHERE k.workspace_owner_id = keep
      AND right(regexp_replace(coalesce(k.phone_number,''),'\D','','g'),9) = right(regexp_replace(coalesce(d.phone_number,''),'\D','','g'),9));
 GET DIAGNOSTICS moved = ROW_COUNT;

 SELECT phone INTO dup_phone FROM auth.users WHERE id = dup;
 SELECT phone INTO dup_name_phone FROM public.profiles WHERE id = dup;

 -- Removal is all or nothing: if anything blocks it, the empty account stays as it was.
 BEGIN
  BEGIN PERFORM public.admin_purge_user_data(dup); EXCEPTION WHEN undefined_function THEN NULL; END;
  DELETE FROM auth.users WHERE id = dup;
  DELETE FROM public.profiles WHERE id = dup;
 EXCEPTION WHEN others THEN RAISE NOTICE 'merge_shay: removal stopped: %', SQLERRM; RETURN;
 END;

 -- The phone sign in of the removed account now opens the kept one (only if it has no phone of its own).
 IF dup_phone IS NOT NULL AND dup_phone <> '' THEN
  UPDATE auth.users SET phone = dup_phone WHERE id = keep AND coalesce(phone,'') = ''
   AND NOT EXISTS(SELECT 1 FROM auth.users o WHERE o.phone = dup_phone AND o.id <> keep);
 END IF;
 UPDATE public.profiles SET phone = coalesce(dup_name_phone, dup_phone) WHERE id = keep AND coalesce(phone,'') = '' AND coalesce(dup_name_phone, dup_phone) IS NOT NULL;

 BEGIN
  INSERT INTO public.audit_logs(actor_id, action, target_table, target_id, details)
  VALUES (keep, 'super_admin.merge_duplicate_account', 'profiles', keep::text, jsonb_build_object('removed', dup, 'moved_leads', moved));
 EXCEPTION WHEN others THEN NULL; END;
END $$;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219160000_merge_shay_accounts') ON CONFLICT DO NOTHING;
