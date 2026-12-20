-- Invite friends: both sides are paid only after the friend's broker license is verified
-- AND the friend signed in with a one time code (phone confirmed by the code login).
-- Until then nothing is paid; the payment is retried automatically when either condition is met.

CREATE OR REPLACE FUNCTION public.invite_friend_ready(_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT
  (EXISTS(SELECT 1 FROM auth.users WHERE id=_user AND phone_confirmed_at IS NOT NULL AND last_sign_in_at IS NOT NULL)
   OR EXISTS(SELECT 1 FROM public.broker_outreach_journeys WHERE broker_id=_user AND first_otp_login_at IS NOT NULL))
  AND (
   EXISTS(SELECT 1 FROM public.profiles WHERE id=_user AND nullif(btrim(locked_broker_name),'') IS NOT NULL)
   OR EXISTS(SELECT 1 FROM public.broker_license_verifications WHERE user_id=_user)
   OR EXISTS(SELECT 1 FROM public.admin_approved_broker_licenses WHERE user_id=_user)
   OR EXISTS(SELECT 1 FROM public.admin_broker_onboarding WHERE user_id=_user AND license_verified_at IS NOT NULL)
   OR EXISTS(SELECT 1 FROM public.affiliate_profiles WHERE user_id=_user AND license_verified_at IS NOT NULL)
  ) $$;
REVOKE ALL ON FUNCTION public.invite_friend_ready(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invite_friend_ready(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.pay_invite_join_bonus(_referral uuid, _deal uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.referrals; reward uuid; u uuid; v_wallet uuid; v_ref numeric; v_friend numeric;
BEGIN
 SELECT * INTO r FROM public.referrals WHERE id=_referral FOR UPDATE;
 IF r.id IS NULL OR r.status='void' OR coalesce(r.fraud_flag,false) OR r.referrer_id=r.referred_user_id THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.invite_dual_rewards WHERE referral_id=r.id OR referred_user_id=r.referred_user_id) THEN RETURN NULL; END IF;
 IF public.is_user_banned(r.referrer_id) OR public.is_user_banned(r.referred_user_id) THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=r.referred_user_id AND (email_confirmed_at IS NOT NULL OR phone_confirmed_at IS NOT NULL)
   AND (_deal IS NOT NULL OR r.created_at <= created_at + interval '3 days')) THEN RETURN NULL; END IF;
 -- Paid only once the friend's broker license is verified and they signed in with a one time code.
 IF NOT public.invite_friend_ready(r.referred_user_id) THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM auth.users a JOIN auth.users b ON b.id=r.referred_user_id WHERE a.id=r.referrer_id AND ((nullif(a.phone,'') IS NOT NULL AND a.phone=b.phone) OR (nullif(a.email,'') IS NOT NULL AND lower(a.email)=lower(b.email)))) THEN RETURN NULL; END IF;
 FOR u IN SELECT x FROM unnest(ARRAY[r.referrer_id,r.referred_user_id]) x ORDER BY x LOOP
  v_wallet:=public.ensure_credit_wallet(u);
  PERFORM 1 FROM public.credit_wallets WHERE id=v_wallet FOR UPDATE;
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.credit_wallets WHERE user_id IN (r.referrer_id,r.referred_user_id) AND frozen) THEN RETURN NULL; END IF;
 SELECT referrer_credits,friend_credits INTO v_ref,v_friend FROM public.invite_bonus_settings WHERE id;
 v_ref:=coalesce(v_ref,50); v_friend:=coalesce(v_friend,25);
 INSERT INTO public.invite_dual_rewards(referral_id,deal_id,referrer_id,referred_user_id,referrer_amount,friend_amount)
 VALUES(r.id,_deal,r.referrer_id,r.referred_user_id,v_ref,v_friend) ON CONFLICT DO NOTHING RETURNING id INTO reward;
 IF reward IS NULL THEN RETURN NULL; END IF;
 IF v_ref>0 THEN PERFORM public.add_credit(r.referrer_id,public.credits_to_ils(v_ref),'referral_reward',reward,v_ref::text||' קרדיטים על הזמנת חבר'); END IF;
 IF v_friend>0 THEN PERFORM public.add_credit(r.referred_user_id,public.credits_to_ils(v_friend),'referral_reward',reward,v_friend::text||' קרדיטים על הצטרפות בהזמנת חבר'); END IF;
 INSERT INTO public.audit_logs(action,actor_id,target_table,target_id,details)
 VALUES('invite_join_bonus_paid',coalesce(auth.uid(),r.referred_user_id),'invite_dual_rewards',reward::text,jsonb_build_object('deal_id',_deal,'referrer_id',r.referrer_id,'referred_user_id',r.referred_user_id,'referrer_amount',v_ref,'friend_amount',v_friend));
 RETURN reward;
END $$;
REVOKE ALL ON FUNCTION public.pay_invite_join_bonus(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pay_invite_join_bonus(uuid, uuid) TO service_role;

-- Retries the payment for a friend once one of the conditions changes.
CREATE OR REPLACE FUNCTION public.retry_invite_join_bonus(_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE rid uuid;
BEGIN
 IF _user IS NULL THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM public.invite_dual_rewards WHERE referred_user_id=_user) THEN RETURN; END IF;
 SELECT id INTO rid FROM public.referrals WHERE referred_user_id=_user ORDER BY created_at LIMIT 1;
 IF rid IS NULL THEN RETURN; END IF;
 BEGIN PERFORM public.pay_invite_join_bonus(rid);
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'invite join bonus retry failed: %', SQLERRM; END;
END $$;
REVOKE ALL ON FUNCTION public.retry_invite_join_bonus(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.retry_invite_join_bonus(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.invite_bonus_retry_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid;
BEGIN
 uid := CASE TG_TABLE_NAME
   WHEN 'users' THEN NEW.id
   WHEN 'profiles' THEN NEW.id
   WHEN 'broker_outreach_journeys' THEN NEW.broker_id
   ELSE NEW.user_id END;
 PERFORM public.retry_invite_join_bonus(uid);
 RETURN NEW;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'invite bonus retry trigger failed: %', SQLERRM; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.invite_bonus_retry_trigger() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_invite_bonus_retry ON auth.users;
CREATE TRIGGER trg_invite_bonus_retry AFTER UPDATE OF phone_confirmed_at, last_sign_in_at ON auth.users
FOR EACH ROW WHEN (NEW.phone_confirmed_at IS NOT NULL AND NEW.last_sign_in_at IS NOT NULL) EXECUTE FUNCTION public.invite_bonus_retry_trigger();
DROP TRIGGER IF EXISTS trg_invite_bonus_retry ON public.broker_outreach_journeys;
CREATE TRIGGER trg_invite_bonus_retry AFTER INSERT OR UPDATE OF first_otp_login_at ON public.broker_outreach_journeys
FOR EACH ROW WHEN (NEW.first_otp_login_at IS NOT NULL) EXECUTE FUNCTION public.invite_bonus_retry_trigger();
DROP TRIGGER IF EXISTS trg_invite_bonus_retry ON public.profiles;
CREATE TRIGGER trg_invite_bonus_retry AFTER UPDATE OF locked_broker_name ON public.profiles
FOR EACH ROW WHEN (nullif(btrim(NEW.locked_broker_name),'') IS NOT NULL) EXECUTE FUNCTION public.invite_bonus_retry_trigger();
DROP TRIGGER IF EXISTS trg_invite_bonus_retry ON public.broker_license_verifications;
CREATE TRIGGER trg_invite_bonus_retry AFTER INSERT OR UPDATE ON public.broker_license_verifications
FOR EACH ROW EXECUTE FUNCTION public.invite_bonus_retry_trigger();
DROP TRIGGER IF EXISTS trg_invite_bonus_retry ON public.admin_approved_broker_licenses;
CREATE TRIGGER trg_invite_bonus_retry AFTER INSERT OR UPDATE ON public.admin_approved_broker_licenses
FOR EACH ROW EXECUTE FUNCTION public.invite_bonus_retry_trigger();
DROP TRIGGER IF EXISTS trg_invite_bonus_retry ON public.admin_broker_onboarding;
CREATE TRIGGER trg_invite_bonus_retry AFTER UPDATE OF license_verified_at ON public.admin_broker_onboarding
FOR EACH ROW WHEN (NEW.license_verified_at IS NOT NULL) EXECUTE FUNCTION public.invite_bonus_retry_trigger();
DROP TRIGGER IF EXISTS trg_invite_bonus_retry ON public.affiliate_profiles;
CREATE TRIGGER trg_invite_bonus_retry AFTER UPDATE OF license_verified_at ON public.affiliate_profiles
FOR EACH ROW WHEN (NEW.license_verified_at IS NOT NULL) EXECUTE FUNCTION public.invite_bonus_retry_trigger();

-- Friends who joined earlier and already meet both conditions get paid now (once).
DO $$ DECLARE u uuid; BEGIN
 FOR u IN SELECT DISTINCT r.referred_user_id FROM public.referrals r
   WHERE NOT EXISTS(SELECT 1 FROM public.invite_dual_rewards d WHERE d.referred_user_id=r.referred_user_id) LOOP
  PERFORM public.retry_invite_join_bonus(u);
 END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261220410000_invite_bonus_after_license_otp') ON CONFLICT DO NOTHING;
