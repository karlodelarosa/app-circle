-- Run after 20270102030000_circle_challenge_rejections.sql in a migrated test database.
-- Covers rejecting, notifying, redoing and restoring challenge submissions and the
-- point reversal. Every fixture and change is rolled back.
BEGIN;

INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
('41000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','feed-admin-a@example.test','',now(),'{}','{}',now(),now()),
('41000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','feed-leader-a@example.test','',now(),'{}','{}',now(),now()),
('41000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','feed-member-a@example.test','',now(),'{}','{}',now(),now()),
('42000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','feed-admin-b@example.test','',now(),'{}','{}',now(),now());

INSERT INTO public.organizations(id,name,slug,plan,status) VALUES
('41000000-0000-0000-0000-000000000010','Feed Test A','feed-test-a','pro','active'),
('42000000-0000-0000-0000-000000000010','Feed Test B','feed-test-b','pro','active');
INSERT INTO public.subscriptions(organization_id,plan,plan_key,status) VALUES
('41000000-0000-0000-0000-000000000010','pro','pro','active'),
('42000000-0000-0000-0000-000000000010','pro','pro','active');
INSERT INTO public.organization_members(user_id,organization_id,role,status) VALUES
('41000000-0000-0000-0000-000000000001','41000000-0000-0000-0000-000000000010','admin','active'),
('42000000-0000-0000-0000-000000000001','42000000-0000-0000-0000-000000000010','admin','active');

ALTER TABLE public.people DISABLE TRIGGER enforce_people_limit_before_insert;
INSERT INTO public.people(id,organization_id,first_name,last_name,email,birthdate,status,membership_type,evangelism_stage) VALUES
('41000000-0000-0000-0000-000000000101','41000000-0000-0000-0000-000000000010','Feed','Leader','feed-leader-a@example.test','1990-01-01','Active','Member','Small Group'),
('41000000-0000-0000-0000-000000000102','41000000-0000-0000-0000-000000000010','Feed','Member','feed-member-a@example.test','1991-01-01','Active','Member','Small Group'),
('42000000-0000-0000-0000-000000000101','42000000-0000-0000-0000-000000000010','Other','Member','feed-admin-b@example.test','1992-01-01','Active','Member','Small Group');
ALTER TABLE public.people ENABLE TRIGGER enforce_people_limit_before_insert;

INSERT INTO public.circle_user_links(organization_id,user_id,person_id,status) VALUES
('41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-000000000101','active'),
('41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000003','41000000-0000-0000-0000-000000000102','active'),
('42000000-0000-0000-0000-000000000010','42000000-0000-0000-0000-000000000001','42000000-0000-0000-0000-000000000101','active');

ALTER TABLE public.cell_groups DISABLE TRIGGER enforce_circle_leader_assignment;
INSERT INTO public.cell_groups(id,organization_id,name,description,location,leader_person_id,status) VALUES
('41000000-0000-0000-0000-000000000201','41000000-0000-0000-0000-000000000010','Feed Circle A','','','41000000-0000-0000-0000-000000000101','active'),
('41000000-0000-0000-0000-000000000202','41000000-0000-0000-0000-000000000010','Feed Circle Other','','','41000000-0000-0000-0000-000000000101','active'),
('42000000-0000-0000-0000-000000000201','42000000-0000-0000-0000-000000000010','Feed Circle B','','','42000000-0000-0000-0000-000000000101','active');
ALTER TABLE public.cell_groups ENABLE TRIGGER enforce_circle_leader_assignment;
ALTER TABLE public.cell_group_members DISABLE TRIGGER enforce_cell_leader_training_trigger;
INSERT INTO public.cell_group_members(cell_group_id,person_id,role) VALUES
('41000000-0000-0000-0000-000000000201','41000000-0000-0000-0000-000000000101','Leader'),
('41000000-0000-0000-0000-000000000201','41000000-0000-0000-0000-000000000102','Member'),
('41000000-0000-0000-0000-000000000202','41000000-0000-0000-0000-000000000101','Leader'),
('42000000-0000-0000-0000-000000000201','42000000-0000-0000-0000-000000000101','Leader');
ALTER TABLE public.cell_group_members ENABLE TRIGGER enforce_cell_leader_training_trigger;



-- Completion fixtures; all mutations roll back.
SELECT public.circle_seed_weekly_challenges('41000000-0000-0000-0000-000000000010');
UPDATE public.circle_weekly_challenge_settings SET enabled=true WHERE organization_id='41000000-0000-0000-0000-000000000010';
UPDATE public.circle_weekly_challenges SET starts_at=(date_trunc('week',now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila')+(week+10)*interval '168 hours', ends_at=(date_trunc('week',now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila')+(week+11)*interval '168 hours' WHERE organization_id='41000000-0000-0000-0000-000000000010';
UPDATE public.circle_weekly_challenges SET starts_at=(date_trunc('week',now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila')-interval '168 hours', ends_at=(date_trunc('week',now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila') WHERE organization_id='41000000-0000-0000-0000-000000000010' AND week=1;
INSERT INTO storage.buckets(id,name,public) VALUES('circle-feed-media','circle-feed-media',false) ON CONFLICT DO NOTHING;
INSERT INTO storage.objects(bucket_id,name,owner_id,metadata) VALUES ('circle-feed-media','41000000-0000-0000-0000-000000000010/41000000-0000-0000-0000-000000000102/challenges/test.webp','41000000-0000-0000-0000-000000000003','{"mimetype":"image/webp","size":100}');
INSERT INTO storage.objects(bucket_id,name,owner_id,metadata) VALUES ('circle-feed-media','41000000-0000-0000-0000-000000000010/41000000-0000-0000-0000-000000000102/challenges/redo.webp','41000000-0000-0000-0000-000000000003','{"mimetype":"image/webp","size":100}');
CREATE FUNCTION pg_temp.act_as(p_user TEXT) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-00000000000'||p_user,true); $$;
CREATE FUNCTION pg_temp.photo(p_name TEXT) RETURNS JSONB LANGUAGE sql AS $$
 SELECT jsonb_build_array(jsonb_build_object('storagePath','41000000-0000-0000-0000-000000000010/41000000-0000-0000-0000-000000000102/challenges/'||p_name||'.webp','altText','A photo','displayOrder',0)); $$;
CREATE FUNCTION pg_temp.expect(p_ok BOOLEAN,p_message TEXT) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF p_ok IS NOT TRUE THEN RAISE EXCEPTION '%',p_message; END IF; END; $$;
CREATE FUNCTION pg_temp.balance() RETURNS INT LANGUAGE sql AS $$ SELECT (public.get_circle_reward_shop('41000000-0000-0000-0000-000000000010')->>'balance')::int; $$;
SELECT set_config('test.mission',(SELECT id::text FROM public.circle_weekly_challenges WHERE organization_id='41000000-0000-0000-0000-000000000010' AND week=1),true);
SELECT pg_temp.act_as('1');
SET LOCAL ROLE authenticated;
SELECT public.set_circle_reward_shop_settings('41000000-0000-0000-0000-000000000010','{"enabled":true,"membership_required_earn":false,"membership_required_spend":false,"rates":{"gathering":50,"reflection":20,"highlight":10,"post":10,"challenge":100}}');
DO $$ DECLARE tier UUID; BEGIN
 SELECT (entry->>'id')::uuid INTO tier FROM jsonb_array_elements(public.get_managed_circle_reward_shop('41000000-0000-0000-0000-000000000010')->'tiers') entry WHERE (entry->>'minimum_level')::int=1;
 PERFORM set_config('test.item',public.save_circle_shop_item('41000000-0000-0000-0000-000000000010',NULL,NULL,jsonb_build_object('title','Coffee','description','','image_url','','tier_id',tier,'price',70,'stock',5,'active',true))::text,true);
END $$;
RESET ROLE;
UPDATE public.circle_shop_earning_periods SET starts_at=now()-interval '1 hour' WHERE organization_id='41000000-0000-0000-0000-000000000010';
SET LOCAL ROLE authenticated;

-- Submit, earn 100 points, spend 70.
SELECT pg_temp.act_as('3');
DO $$ DECLARE mission UUID:=current_setting('test.mission')::uuid; BEGIN
 PERFORM public.complete_circle_weekly_challenge(mission,'41000000-0000-0000-0000-000000000201','circle','Unrelated photo',pg_temp.photo('test'));
 PERFORM pg_temp.expect(pg_temp.balance()=100,'Challenge did not earn points');
 PERFORM public.request_circle_shop_item('41000000-0000-0000-0000-000000000010',current_setting('test.item')::uuid,70,'41000000-0000-0000-0000-000000000901');
 PERFORM pg_temp.expect(pg_temp.balance()=30,'Setup spend failed');
END $$;
RESET ROLE;
SELECT set_config('test.post',(SELECT feed_post_id::text FROM public.circle_weekly_challenge_completions WHERE challenge_id=current_setting('test.mission')::uuid),true);
SET LOCAL ROLE authenticated;

-- Members, leaders and other organizations cannot review.
DO $$ DECLARE account TEXT; BEGIN
 FOREACH account IN ARRAY ARRAY['41000000-0000-0000-0000-000000000003','41000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000001'] LOOP
  PERFORM set_config('request.jwt.claim.sub',account,true);
  BEGIN PERFORM public.reject_circle_challenge_submission('41000000-0000-0000-0000-000000000010',current_setting('test.post')::uuid,'No','');
   RAISE EXCEPTION 'Unauthorized rejection by %',account; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.get_managed_circle_challenge_submissions('41000000-0000-0000-0000-000000000010',current_setting('test.mission')::uuid);
   RAISE EXCEPTION 'Unauthorized review list by %',account; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 -- An admin of another organization cannot reach this post through their own.
 BEGIN PERFORM public.reject_circle_challenge_submission('42000000-0000-0000-0000-000000000010',current_setting('test.post')::uuid,'No','');
  RAISE EXCEPTION 'Cross-organization rejection'; EXCEPTION WHEN no_data_found THEN NULL; END;
 BEGIN PERFORM 1 FROM public.circle_challenge_rejections; RAISE EXCEPTION 'Direct table access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

SELECT pg_temp.act_as('1');
DO $$ DECLARE list JSONB; result JSONB; BEGIN
 list:=public.get_managed_circle_challenge_submissions('41000000-0000-0000-0000-000000000010',current_setting('test.mission')::uuid);
 PERFORM pg_temp.expect((list->>'total')::int=1 AND list->'submissions'->0->>'status'='accepted' AND list->'submissions'->0->>'member_name'='Feed Member' AND jsonb_array_length(list->'submissions'->0->'photos')=1,'Review list is incomplete: '||list::text);
 PERFORM pg_temp.expect((SELECT count(*)=1 FROM storage.objects WHERE name LIKE '%/challenges/test.webp'),'Admin cannot view the photo');
 BEGIN PERFORM public.reject_circle_challenge_submission('41000000-0000-0000-0000-000000000010',current_setting('test.post')::uuid,'  ','');
  RAISE EXCEPTION 'Blank reason accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 result:=public.reject_circle_challenge_submission('41000000-0000-0000-0000-000000000010',current_setting('test.post')::uuid,'Photo does not match the challenge','Please show your Circle');
 PERFORM pg_temp.expect((result->>'points_removed')::int=30,'Took more or less than the unspent points: '||result::text);
 PERFORM set_config('test.rejection',result->>'id',true);
 BEGIN PERFORM public.reject_circle_challenge_submission('41000000-0000-0000-0000-000000000010',current_setting('test.post')::uuid,'Again','');
  RAISE EXCEPTION 'Double rejection accepted'; EXCEPTION WHEN no_data_found THEN NULL; END;
 list:=public.get_managed_circle_challenge_submissions('41000000-0000-0000-0000-000000000010',current_setting('test.mission')::uuid);
 PERFORM pg_temp.expect(list->'submissions'->0->>'status'='rejected' AND (list->'submissions'->0->>'can_restore')::boolean,'Rejection missing from list: '||list::text);
 PERFORM pg_temp.expect((SELECT count(*)=1 FROM storage.objects WHERE name LIKE '%/challenges/test.webp'),'Admin lost the rejected photo');
END $$;
-- The ordinary moderation control cannot bring a rejected post back.
RESET ROLE;
DO $$ DECLARE item UUID; BEGIN
 SELECT id INTO item FROM public.circle_feed_items WHERE source_id=current_setting('test.post')::uuid;
 BEGIN PERFORM public.set_circle_feed_item_hidden(item,false); RAISE EXCEPTION 'Rejected post was unhidden'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SET LOCAL ROLE authenticated;

SELECT pg_temp.act_as('3');
DO $$ DECLARE mission UUID:=current_setting('test.mission')::uuid; context JSONB; notice JSONB; BEGIN
 context:=public.get_circle_weekly_challenge_context(mission);
 PERFORM pg_temp.expect(context->'completion'='null'::jsonb AND context->'rejection'->>'note'='Please show your Circle' AND jsonb_array_length(context->'submissions')=0,'Member state is wrong: '||context::text);
 notice:=public.get_circle_feed_notifications()->'notifications'->0;
 PERFORM pg_temp.expect(notice->>'kind'='challenge_rejected' AND notice->>'challengeId'=mission::text AND notice->>'actorName'='Your church team' AND notice->>'readAt' IS NULL,'Member was not notified: '||notice::text);
 PERFORM pg_temp.expect((public.get_circle_weekly_challenge_progress()->>'earned')::int=0,'Badge survived rejection');
 PERFORM pg_temp.expect((public.get_circle_member_growth('41000000-0000-0000-0000-000000000102')->'own'->>'xp')::int=0,'XP survived rejection');
 PERFORM pg_temp.expect(pg_temp.balance()=0 AND pg_temp.balance()=0,'Rejected challenge earned again');
 -- Redo gives back the 30 taken, not another 100.
 PERFORM public.complete_circle_weekly_challenge(mission,'41000000-0000-0000-0000-000000000201','circle','The right photo',pg_temp.photo('redo'));
 PERFORM pg_temp.expect(pg_temp.balance()=30 AND pg_temp.balance()=30,'Redo did not return exactly the points taken');
 context:=public.get_circle_weekly_challenge_context(mission);
 PERFORM pg_temp.expect(context->'rejection'='null'::jsonb AND context->'completion'->>'feedItemId' IS NOT NULL,'Redo still looks rejected: '||context::text);
 PERFORM pg_temp.expect((public.get_circle_weekly_challenge_progress()->>'earned')::int=1,'Redo did not earn the badge');
END $$;

SELECT pg_temp.act_as('1');
DO $$ BEGIN
 BEGIN PERFORM public.restore_circle_challenge_submission('41000000-0000-0000-0000-000000000010',current_setting('test.rejection')::uuid);
  RAISE EXCEPTION 'Restored over a new submission'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
RESET ROLE;
SELECT set_config('test.post',(SELECT feed_post_id::text FROM public.circle_weekly_challenge_completions WHERE challenge_id=current_setting('test.mission')::uuid),true);
SET LOCAL ROLE authenticated;
-- Rejecting the redo and undoing it is balance neutral and keeps the original time.
DO $$ DECLARE result JSONB; BEGIN
 result:=public.reject_circle_challenge_submission('41000000-0000-0000-0000-000000000010',current_setting('test.post')::uuid,'Mistake');
 PERFORM pg_temp.expect((result->>'points_removed')::int=30,'Second rejection took the wrong amount: '||result::text);
 PERFORM public.restore_circle_challenge_submission('41000000-0000-0000-0000-000000000010',(result->>'id')::uuid);
 PERFORM public.restore_circle_challenge_submission('41000000-0000-0000-0000-000000000010',(result->>'id')::uuid);
END $$;
SELECT pg_temp.act_as('3');
DO $$ DECLARE mission UUID:=current_setting('test.mission')::uuid; notices JSONB; BEGIN
 PERFORM pg_temp.expect(pg_temp.balance()=30,'Undo did not return the points');
 PERFORM pg_temp.expect(public.get_circle_weekly_challenge_context(mission)->'completion'->>'feedItemId' IS NOT NULL,'Undo did not restore the story');
 notices:=public.get_circle_feed_notifications()->'notifications';
 PERFORM pg_temp.expect(EXISTS(SELECT 1 FROM jsonb_array_elements(notices) notice WHERE notice->>'kind'='challenge_restored' AND notice->>'challengeId'=mission::text),'Member was not told about the undo');
END $$;
RESET ROLE;
SELECT pg_temp.expect((SELECT balance FROM public.circle_shop_wallets WHERE person_id='41000000-0000-0000-0000-000000000102')=(SELECT sum(amount) FROM public.circle_shop_transactions WHERE person_id='41000000-0000-0000-0000-000000000102'),'Wallet and ledger disagree');
-- Deleting a rejected post keeps the review record but rules out undo.
SELECT pg_temp.act_as('1');
SET LOCAL ROLE authenticated;
SELECT set_config('test.rejection',public.reject_circle_challenge_submission('41000000-0000-0000-0000-000000000010',current_setting('test.post')::uuid,'Not complete')->>'id',true);
RESET ROLE;
DELETE FROM public.circle_feed_posts WHERE id=current_setting('test.post')::uuid;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN PERFORM public.restore_circle_challenge_submission('41000000-0000-0000-0000-000000000010',current_setting('test.rejection')::uuid);
  RAISE EXCEPTION 'Restored a deleted post'; EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM pg_temp.expect((public.get_managed_circle_challenge_submissions('41000000-0000-0000-0000-000000000010',current_setting('test.mission')::uuid)->>'total')::int=2,'Review history was lost');
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'circle_challenge_rejections passed' AS result;
