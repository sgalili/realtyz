-- At the platform owner's request: his own number (054-6811841) is removed as a client from the CRM of מירי אורן and of רומנו מזרחי.
-- Only these two workspaces, only cards with this exact number; the same cleanup as delete_leads_cascade.
DO $$
DECLARE ids uuid[]; t text;
BEGIN
 SELECT array_agg(l.id) INTO ids
 FROM public.leads l JOIN public.profiles p ON p.id = l.workspace_owner_id
 WHERE right(regexp_replace(coalesce(l.phone_number,''), '\D', '', 'g'), 9) = '546811841'
   AND btrim(p.full_name) IN ('מירי אורן', 'רומנו מזרחי');
 IF ids IS NULL THEN RETURN; END IF;
 FOREACH t IN ARRAY ARRAY['approval_queue','campaign_logs','trial_autopilot_messages','trial_inbound_replies','interaction_activity_log','scheduled_items','outreach_suggestions','deal_room_comments','escalation_alerts','client_portal_links','broker_referrals','meetings','booking_tokens'] LOOP
  BEGIN EXECUTE format('DELETE FROM public.%I WHERE lead_id = ANY($1)', t) USING ids;
  EXCEPTION WHEN undefined_table OR undefined_column THEN NULL; END;
 END LOOP;
 DELETE FROM public.leads WHERE id = ANY(ids);
 BEGIN
  INSERT INTO public.audit_logs(actor_id, action, target_table, details)
  SELECT r.user_id, 'super_admin.remove_owner_from_broker_crms', 'leads', jsonb_build_object('count', array_length(ids,1), 'ids', to_jsonb(ids))
  FROM public.user_roles r WHERE r.role = 'super_admin' ORDER BY r.user_id LIMIT 1;
 EXCEPTION WHEN others THEN NULL; END;
END $$;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219150000_remove_shay_from_broker_crms') ON CONFLICT DO NOTHING;
