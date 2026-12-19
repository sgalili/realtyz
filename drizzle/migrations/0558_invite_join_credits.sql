-- Invite friends: both sides are paid as soon as the friend joins, no deal needed.
-- Amounts stay configurable (super admin billing screen, invite_bonus_settings): inviter 50, friend 25.
-- The welcome gift every new account gets goes up to 25, so a friend who joins starts with 50.

-- Welcome gift: 25 credits for every new account.
ALTER TABLE public.signup_bonus_settings ALTER COLUMN bonus_credits SET DEFAULT 25;
INSERT INTO public.signup_bonus_settings(id, bonus_credits) VALUES (true, 25)
ON CONFLICT (id) DO UPDATE SET bonus_credits = 25, updated_at = now();

-- Invite bonus: inviter 50, friend 25 (on top of the welcome gift).
ALTER TABLE public.invite_bonus_settings
  ALTER COLUMN referrer_credits SET DEFAULT 50,
  ALTER COLUMN friend_credits SET DEFAULT 25;
INSERT INTO public.invite_bonus_settings(id, referrer_credits, friend_credits, updated_at) VALUES (true, 50, 25, now())
ON CONFLICT (id) DO UPDATE SET referrer_credits = 50, friend_credits = 25, updated_at = now();

CREATE OR REPLACE FUNCTION public.get_invite_bonus_settings() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce((SELECT jsonb_build_object('referrer_credits',referrer_credits,'friend_credits',friend_credits) FROM public.invite_bonus_settings WHERE id),jsonb_build_object('referrer_credits',50,'friend_credits',25)) $$;
GRANT EXECUTE ON FUNCTION public.get_invite_bonus_settings() TO authenticated, anon;

-- A reward row no longer needs a deal, and keeps whatever amounts were configured when it was paid.
ALTER TABLE public.invite_dual_rewards
  ALTER COLUMN deal_id DROP NOT NULL,
  ALTER COLUMN referrer_amount DROP DEFAULT,
  ALTER COLUMN friend_amount DROP DEFAULT,
  DROP CONSTRAINT IF EXISTS invite_dual_rewards_referrer_amount_check,
  DROP CONSTRAINT IF EXISTS invite_dual_rewards_friend_amount_check;

-- Pays the invite bonus once per invited friend. Without a deal, only a fresh account counts:
-- the invite link must be attributed within 3 days of signing up.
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

-- Paid the moment the invite is attributed to the new account.
CREATE OR REPLACE FUNCTION public.invite_join_bonus_on_referral()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 BEGIN PERFORM public.pay_invite_join_bonus(NEW.id);
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'invite join bonus failed: %', SQLERRM; END;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.invite_join_bonus_on_referral() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_invite_join_bonus ON public.referrals;
CREATE TRIGGER trg_invite_join_bonus AFTER INSERT ON public.referrals
FOR EACH ROW EXECUTE FUNCTION public.invite_join_bonus_on_referral();

-- Fallback: a friend who was not paid on joining (older invites, or not yet confirmed then) is paid on the first approved deal.
CREATE OR REPLACE FUNCTION public.pay_invite_dual_bonus()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE rid uuid;
BEGIN
 IF NEW.status<>'approved' OR (TG_OP='UPDATE' AND OLD.status='approved') THEN RETURN NEW; END IF;
 SELECT id INTO rid FROM public.referrals WHERE referred_user_id=NEW.user_id AND created_at<=NEW.created_at;
 IF rid IS NOT NULL THEN
  BEGIN PERFORM public.pay_invite_join_bonus(rid, NEW.id);
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'invite bonus on deal failed: %', SQLERRM; END;
 END IF;
 RETURN NEW;
END $$;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261219220000_invite_join_credits') ON CONFLICT DO NOTHING;
