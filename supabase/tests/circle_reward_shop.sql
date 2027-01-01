-- Run in a migrated test database. All fixtures and changes roll back.
BEGIN;
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
('61000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','shop-admin@example.test','',now(),'{}','{}',now(),now()),
('61000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','shop-member@example.test','',now(),'{}','{}',now(),now()),
('61000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','shop-other@example.test','',now(),'{}','{}',now(),now());
INSERT INTO public.organizations(id,name,slug,plan,status) VALUES
('61000000-0000-0000-0000-000000000010','Shop Test','shop-test','pro','active'),
('61000000-0000-0000-0000-000000000020','Other Shop Test','other-shop-test','pro','active');
INSERT INTO public.subscriptions(organization_id,plan,plan_key,status) VALUES
('61000000-0000-0000-0000-000000000010','pro','pro','active'),
('61000000-0000-0000-0000-000000000020','pro','pro','active');
INSERT INTO public.organization_members(user_id,organization_id,role,status) VALUES
('61000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000010','admin','active');
INSERT INTO public.people(id,organization_id,first_name,last_name,email,birthdate,status,membership_type,evangelism_stage) VALUES
('61000000-0000-0000-0000-000000000102','61000000-0000-0000-0000-000000000010','Reward','Member','shop-member@example.test','1990-01-01','Active','Member','Small Group'),
('61000000-0000-0000-0000-000000000103','61000000-0000-0000-0000-000000000020','Other','Member','shop-other@example.test','1990-01-01','Active','Member','Small Group');
INSERT INTO public.circle_user_links(organization_id,user_id,person_id,status) VALUES
('61000000-0000-0000-0000-000000000010','61000000-0000-0000-0000-000000000002','61000000-0000-0000-0000-000000000102','active'),
('61000000-0000-0000-0000-000000000020','61000000-0000-0000-0000-000000000003','61000000-0000-0000-0000-000000000103','active');

INSERT INTO public.cell_groups(id,organization_id,name,status) VALUES('61000000-0000-0000-0000-000000000201','61000000-0000-0000-0000-000000000010','Shop Group','active');
INSERT INTO public.cell_group_members(cell_group_id,person_id) VALUES('61000000-0000-0000-0000-000000000201','61000000-0000-0000-0000-000000000102');
SELECT set_config('request.jwt.claim.sub','61000000-0000-0000-0000-000000000001',true);
SET LOCAL ROLE authenticated;
SELECT public.get_managed_circle_reward_shop('61000000-0000-0000-0000-000000000010');
SELECT public.set_circle_reward_shop_settings('61000000-0000-0000-0000-000000000010','{"enabled":true,"membership_required_earn":true,"membership_required_spend":true,"rates":{"gathering":50,"reflection":20,"highlight":10,"post":100,"challenge":100}}');
DO $$ DECLARE shop JSONB; tier UUID; higher UUID; coffee UUID; BEGIN
 shop:=public.get_managed_circle_reward_shop('61000000-0000-0000-0000-000000000010');
 SELECT (entry->>'id')::uuid INTO tier FROM jsonb_array_elements(shop->'tiers') entry WHERE (entry->>'minimum_level')::int=1;
 SELECT (entry->>'id')::uuid INTO higher FROM jsonb_array_elements(shop->'tiers') entry WHERE (entry->>'minimum_level')::int=3;
 coffee:=public.save_circle_shop_item('61000000-0000-0000-0000-000000000010',NULL,NULL,jsonb_build_object('title','Coffee','description','One drink','image_url','','tier_id',tier,'price',100,'stock',1,'active',true));
 PERFORM set_config('test.shop_coffee',coffee::text,true);
 PERFORM set_config('test.shop_journal',public.save_circle_shop_item('61000000-0000-0000-0000-000000000010',NULL,NULL,jsonb_build_object('title','Journal','description','','image_url','','tier_id',higher,'price',10,'stock',2,'active',true))::text,true);
 BEGIN
  PERFORM public.save_circle_shop_item('61000000-0000-0000-0000-000000000010',NULL,NULL,jsonb_build_object('title','Bad','description','','image_url','','tier_id',tier,'price',0,'stock',-1,'active',true));
  RAISE EXCEPTION 'Invalid item accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
RESET ROLE;
-- An existing activity from before the shop opens earns no retroactive points.
INSERT INTO public.circle_feed_posts(id,organization_id,author_person_id,audience,body,created_at) VALUES
('61000000-0000-0000-0000-000000000301','61000000-0000-0000-0000-000000000010','61000000-0000-0000-0000-000000000102','organization','Before the shop opened',now()-interval '2 days');
SELECT set_config('request.jwt.claim.sub','61000000-0000-0000-0000-000000000002',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF (public.get_circle_reward_shop('61000000-0000-0000-0000-000000000010')->>'balance')::int<>0 THEN RAISE EXCEPTION 'Historical XP became points'; END IF;
 BEGIN
  PERFORM public.get_managed_circle_reward_shop('61000000-0000-0000-0000-000000000010');
  RAISE EXCEPTION 'Member accessed administration';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM 1 FROM public.circle_shop_wallets;
  RAISE EXCEPTION 'Direct wallet access allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
-- Advance only fixture eligibility/activation times; a new activity earns points.
UPDATE public.circle_shop_earning_periods SET starts_at=now()-interval '1 hour' WHERE organization_id='61000000-0000-0000-0000-000000000010';
UPDATE public.circle_shop_membership_periods SET starts_at=now()-interval '2 hours' WHERE organization_id='61000000-0000-0000-0000-000000000010';
INSERT INTO public.circle_feed_posts(id,organization_id,author_person_id,audience,body,created_at) VALUES
('61000000-0000-0000-0000-000000000302','61000000-0000-0000-0000-000000000010','61000000-0000-0000-0000-000000000102','organization','An eligible activity',now()-interval '1 minute');
SET LOCAL ROLE authenticated;
DO $$ DECLARE shop JSONB; request UUID; duplicate UUID; BEGIN
 shop:=public.get_circle_reward_shop('61000000-0000-0000-0000-000000000010');
 IF (shop->>'balance')::int<>100 THEN RAISE EXCEPTION 'Eligible activity did not earn once: %',shop; END IF;
 IF (public.get_circle_reward_shop('61000000-0000-0000-0000-000000000010')->>'balance')::int<>100 THEN RAISE EXCEPTION 'Repeated read duplicated points'; END IF;
 BEGIN
  PERFORM public.request_circle_shop_item('61000000-0000-0000-0000-000000000010',current_setting('test.shop_journal')::uuid,10,'61000000-0000-0000-0000-000000000901');
  RAISE EXCEPTION 'Locked tier was redeemable';
 EXCEPTION WHEN check_violation THEN NULL; END;
 request:=public.request_circle_shop_item('61000000-0000-0000-0000-000000000010',current_setting('test.shop_coffee')::uuid,100,'61000000-0000-0000-0000-000000000902');
 duplicate:=public.request_circle_shop_item('61000000-0000-0000-0000-000000000010',current_setting('test.shop_coffee')::uuid,100,'61000000-0000-0000-0000-000000000902');
 IF request<>duplicate THEN RAISE EXCEPTION 'Retry created a second request'; END IF;
 PERFORM set_config('test.shop_request',request::text,true);
 shop:=public.get_circle_reward_shop('61000000-0000-0000-0000-000000000010');
 IF (shop->>'balance')::int<>0 OR (shop->>'reserved')::int<>100 OR jsonb_array_length(shop->'redemptions')<>1 THEN RAISE EXCEPTION 'Reservation not atomic: %',shop; END IF;
 BEGIN
  PERFORM public.update_circle_shop_redemption('61000000-0000-0000-0000-000000000010',request,'redeemed',true,'');
  RAISE EXCEPTION 'Member self-confirmed handover';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- Cancelling is safe to retry and returns both points and stock once.
 PERFORM public.update_circle_shop_redemption('61000000-0000-0000-0000-000000000010',request,'cancelled',false,'Changed my mind');
 PERFORM public.update_circle_shop_redemption('61000000-0000-0000-0000-000000000010',request,'cancelled',false,'Changed my mind');
 shop:=public.get_circle_reward_shop('61000000-0000-0000-0000-000000000010');
 IF (shop->>'balance')::int<>100 OR (SELECT (entry->>'stock')::int FROM jsonb_array_elements(shop->'items') entry WHERE entry->>'title'='Coffee')<>1 THEN RAISE EXCEPTION 'Refund or stock duplicated'; END IF;
 request:=public.request_circle_shop_item('61000000-0000-0000-0000-000000000010',current_setting('test.shop_coffee')::uuid,100,'61000000-0000-0000-0000-000000000903');
 PERFORM set_config('test.shop_request',request::text,true);
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','61000000-0000-0000-0000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE request UUID:=current_setting('test.shop_request')::uuid; item JSONB; shop JSONB; BEGIN
 shop:=public.get_managed_circle_reward_shop('61000000-0000-0000-0000-000000000010');
 SELECT entry INTO item FROM jsonb_array_elements(shop->'items') entry WHERE entry->>'title'='Coffee';
 BEGIN
  PERFORM public.save_circle_shop_item('61000000-0000-0000-0000-000000000010',(item->>'id')::uuid,1,item||'{"stock":20}'::jsonb);
  RAISE EXCEPTION 'Stale stock overwrite succeeded';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 PERFORM public.save_circle_shop_item('61000000-0000-0000-0000-000000000010',(item->>'id')::uuid,(item->>'version')::int,item||'{"title":"New coffee name","price":125}'::jsonb);
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.get_managed_circle_reward_shop('61000000-0000-0000-0000-000000000010')->'redemptions') entry WHERE entry->>'id'=request::text AND entry->>'title'='Coffee' AND (entry->>'price')::int=100) THEN RAISE EXCEPTION 'Catalog edit rewrote an existing request'; END IF;

 BEGIN
  PERFORM public.update_circle_shop_redemption('61000000-0000-0000-0000-000000000010',request,'redeemed',false,'');
  RAISE EXCEPTION 'Unconfirmed handover accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM public.update_circle_shop_redemption('61000000-0000-0000-0000-000000000010',request,'ready',false,'');
 PERFORM public.update_circle_shop_redemption('61000000-0000-0000-0000-000000000010',request,'redeemed',true,'Handed over at church');
 PERFORM public.update_circle_shop_redemption('61000000-0000-0000-0000-000000000010',request,'redeemed',true,'Handed over at church');
 BEGIN
  PERFORM public.update_circle_shop_redemption('61000000-0000-0000-0000-000000000010',request,'cancelled',false,'Undo');
  RAISE EXCEPTION 'Redeemed reward was refunded';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.circle_shop_redemptions WHERE id=current_setting('test.shop_request')::uuid AND status='redeemed' AND redeemed_at IS NOT NULL AND redeemed_by='61000000-0000-0000-0000-000000000001') THEN RAISE EXCEPTION 'Handover actor/timestamp not recorded'; END IF;
 IF (SELECT count(*) FROM public.circle_shop_redemption_events WHERE redemption_id=current_setting('test.shop_request')::uuid AND status='redeemed')<>1 THEN RAISE EXCEPTION 'Handover event duplicated'; END IF;
 IF (SELECT balance FROM public.circle_shop_wallets WHERE person_id='61000000-0000-0000-0000-000000000102')<>0 THEN RAISE EXCEPTION 'Wallet balance changed during handover'; END IF;
END $$;
-- An inactive group preserves balances and receipts but prevents new spending.
UPDATE public.cell_groups SET status='graduated' WHERE id='61000000-0000-0000-0000-000000000201';
UPDATE public.circle_shop_membership_periods SET ends_at=now()-interval '10 seconds' WHERE organization_id='61000000-0000-0000-0000-000000000010' AND person_id='61000000-0000-0000-0000-000000000102';
INSERT INTO public.circle_bible_highlights(organization_id,person_id,translation,book,chapter,verse,reference,verse_text,copyright,created_at) VALUES('61000000-0000-0000-0000-000000000010','61000000-0000-0000-0000-000000000102','niv','JHN',4,1,'John 4:1','Test fixture','Test fixture',now()-interval '5 seconds');
SELECT set_config('request.jwt.claim.sub','61000000-0000-0000-0000-000000000002',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE shop JSONB; BEGIN
 shop:=public.get_circle_reward_shop('61000000-0000-0000-0000-000000000010');
 IF (shop->>'eligible')::boolean OR (shop->>'balance')::int<>0 THEN RAISE EXCEPTION 'Leaving did not gate spending or ineligible activity earned points'; END IF;
 IF jsonb_array_length(shop->'redemptions')<>2 THEN RAISE EXCEPTION 'Membership loss erased history'; END IF;
 BEGIN
  PERFORM public.request_circle_shop_item('61000000-0000-0000-0000-000000000010',current_setting('test.shop_coffee')::uuid,125,'61000000-0000-0000-0000-000000000904');
  RAISE EXCEPTION 'Nonmember requested reward';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
UPDATE public.cell_groups SET status='active' WHERE id='61000000-0000-0000-0000-000000000201';
SET LOCAL ROLE authenticated;
DO $$ DECLARE shop JSONB; BEGIN
 shop:=public.get_circle_reward_shop('61000000-0000-0000-0000-000000000010');
 IF NOT (shop->>'eligible')::boolean OR (shop->>'balance')::int<>0 THEN RAISE EXCEPTION 'Rejoining retroactively earned points from an ineligible period'; END IF;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','61000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN
  PERFORM public.get_circle_reward_shop('61000000-0000-0000-0000-000000000010');
  RAISE EXCEPTION 'Cross-organization wallet access allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
