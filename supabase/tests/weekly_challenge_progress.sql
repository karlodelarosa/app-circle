-- Self-contained community-feed authorization, trigger, moderation, and
-- notification coverage. Every fixture and state change is rolled back.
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
INSERT INTO storage.objects(bucket_id,name,owner_id,metadata,created_at) VALUES ('circle-feed-media','41000000-0000-0000-0000-000000000010/41000000-0000-0000-0000-000000000102/challenges/expired.webp','41000000-0000-0000-0000-000000000003','{"mimetype":"image/webp","size":100}',now()-interval '3 days');
SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE mission UUID; future_mission UUID; result JSONB; again JSONB; photo JSONB; post UUID; item UUID; rejected BOOLEAN; payload JSONB;
BEGIN
 SELECT id INTO mission FROM public.circle_weekly_challenges WHERE week=1;
 SELECT id INTO future_mission FROM public.circle_weekly_challenges WHERE week=2;
 photo:='[{"storagePath":"41000000-0000-0000-0000-000000000010/41000000-0000-0000-0000-000000000102/challenges/test.webp","altText":"A selfie","displayOrder":0}]';
 rejected:=false;
 BEGIN PERFORM public.complete_circle_weekly_challenge(future_mission,'41000000-0000-0000-0000-000000000201','circle','My introduction',photo); EXCEPTION WHEN check_violation THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Future mission accepted'; END IF;
 rejected:=false;
 BEGIN PERFORM public.complete_circle_weekly_challenge(mission,'41000000-0000-0000-0000-000000000202','circle','Hello',photo); EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Nonmember Circle accepted'; END IF;
 rejected:=false;
 BEGIN PERFORM public.complete_circle_weekly_challenge(mission,'41000000-0000-0000-0000-000000000201','circle','Hello','[]'); EXCEPTION WHEN check_violation THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Photo mission accepted without photo'; END IF;
 rejected:=false;
 BEGIN PERFORM public.complete_circle_weekly_challenge(mission,'41000000-0000-0000-0000-000000000201','circle','Hello',replace(photo::text,'000000000102/challenges','000000000101/challenges')::jsonb); EXCEPTION WHEN check_violation THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Unowned photo accepted'; END IF;
 INSERT INTO public.circle_feed_posts(organization_id,author_person_id,audience,body) VALUES('41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000102','organization','Ordinary post') RETURNING id INTO post;
 rejected:=false;
 BEGIN INSERT INTO public.circle_feed_post_photos(organization_id,post_id,storage_path,alt_text,display_order) VALUES('41000000-0000-0000-0000-000000000010',post,'41000000-0000-0000-0000-000000000010/41000000-0000-0000-0000-000000000102/challenges/expired.webp','Expired',0); EXCEPTION WHEN check_violation THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Expired upload could be linked outside completion RPC'; END IF;
 DELETE FROM public.circle_feed_posts WHERE id=post;
 result:=public.complete_circle_weekly_challenge(mission,'41000000-0000-0000-0000-000000000201','circle','My introduction',photo);
 again:=public.complete_circle_weekly_challenge(mission,'41000000-0000-0000-0000-000000000201','circle','My introduction',photo);
 IF result<>again OR NOT (result->>'late')::boolean THEN RAISE EXCEPTION 'Retry duplicated completion or catch-up missing'; END IF;
 item:=(result->>'feedItemId')::uuid;
 payload:=public.get_circle_community_feed_item(item);
 IF (public.get_circle_weekly_challenge_progress('41000000-0000-0000-0000-000000000102','41000000-0000-0000-0000-000000000201')->>'earned')::int<>1 THEN RAISE EXCEPTION 'Profile achievement not awarded'; END IF;
 IF (public.get_circle_weekly_challenge_progress('41000000-0000-0000-0000-000000000102','41000000-0000-0000-0000-000000000201')->'circleCounts'->0->>'count')::int<>1 THEN RAISE EXCEPTION 'Circle count incorrect'; END IF;
 IF payload->'challenge'->>'title'<>'Hello, Circles!' THEN RAISE EXCEPTION 'Challenge tag missing'; END IF;
 post:=(payload->>'sourceId')::uuid;
 IF public.circle_challenge_media_removable(photo->0->>'storagePath') THEN RAISE EXCEPTION 'Referenced challenge media can be deleted'; END IF;
 IF (SELECT count(*) FROM public.circle_feed_posts WHERE author_person_id='41000000-0000-0000-0000-000000000102')<>1 THEN RAISE EXCEPTION 'Failed requests left posts behind'; END IF;
 rejected:=false;
 BEGIN UPDATE public.circle_feed_posts SET body='' WHERE id=post; EXCEPTION WHEN check_violation THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Mission text could be erased'; END IF;
 rejected:=false;
 BEGIN DELETE FROM public.circle_feed_post_photos WHERE post_id=post; SET CONSTRAINTS ALL IMMEDIATE; EXCEPTION WHEN check_violation THEN rejected:=true; END;
 SET CONSTRAINTS ALL DEFERRED;
 IF NOT rejected THEN RAISE EXCEPTION 'Last required photo was removable'; END IF;
 PERFORM public.set_circle_feed_personally_hidden(item,true);
 IF NOT (public.get_circle_weekly_challenge_context(mission)->'completion'->>'hiddenByMe')::boolean THEN RAISE EXCEPTION 'Personal hide state missing from completion'; END IF;
 PERFORM public.set_circle_feed_personally_hidden(item,false);
 PERFORM set_config('test.challenge_item',item::text,true);
 PERFORM set_config('test.challenge_post',post::text,true);
 PERFORM set_config('test.challenge_id',mission::text,true);
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000001',true);
SET LOCAL ROLE authenticated;
SELECT public.set_circle_feed_item_hidden(current_setting('test.challenge_item')::uuid,true);
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF (public.get_circle_weekly_challenge_progress('41000000-0000-0000-0000-000000000102',NULL)->>'earned')::int<>0 THEN RAISE EXCEPTION 'Moderated post still awards badge'; END IF;
 IF NOT (public.get_circle_weekly_challenge_context(current_setting('test.challenge_id')::uuid)->'completion'->>'suspended')::boolean THEN RAISE EXCEPTION 'Moderation did not suspend completion'; END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','42000000-0000-0000-0000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE rejected BOOLEAN:=false; BEGIN
 IF EXISTS(SELECT 1 FROM public.circle_weekly_challenge_completions) THEN RAISE EXCEPTION 'Completion leaked cross tenant'; END IF;
 BEGIN PERFORM public.get_circle_weekly_challenge_context(current_setting('test.challenge_id')::uuid); EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Context leaked cross tenant'; END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000001',true);
SET LOCAL ROLE authenticated;
SELECT public.set_circle_feed_item_hidden(current_setting('test.challenge_item')::uuid,false);
RESET ROLE;
-- A member leaving the Circle retains completion metadata but no private story access.
INSERT INTO public.cell_group_members(cell_group_id,person_id,role) VALUES('41000000-0000-0000-0000-000000000202','41000000-0000-0000-0000-000000000102','Member');
DELETE FROM public.cell_group_members WHERE person_id='41000000-0000-0000-0000-000000000102' AND cell_group_id='41000000-0000-0000-0000-000000000201';
SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE context JSONB; BEGIN
 context:=public.get_circle_weekly_challenge_context(current_setting('test.challenge_id')::uuid);
 IF public.get_circle_weekly_challenge_progress('41000000-0000-0000-0000-000000000102','41000000-0000-0000-0000-000000000202')->'achievements'->0->>'feedItemId' IS NOT NULL THEN RAISE EXCEPTION 'Badge leaked private post after moving'; END IF;
 IF jsonb_array_length(context->'submissions')<>0 OR context->'completion' IS NULL OR context->'completion'->>'feedItemId' IS NOT NULL THEN RAISE EXCEPTION 'Private access or historical completion incorrect after leaving Circle'; END IF;
END $$;
RESET ROLE;
INSERT INTO public.cell_group_members(cell_group_id,person_id,role) VALUES('41000000-0000-0000-0000-000000000201','41000000-0000-0000-0000-000000000102','Member');
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.get_abandoned_circle_challenge_uploads(integer)','EXECUTE') THEN RAISE EXCEPTION 'Member can list maintenance candidates'; END IF;
END $$;

SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF (public.get_circle_weekly_challenge_context(current_setting('test.challenge_id')::uuid)->'completion'->>'suspended')::boolean THEN RAISE EXCEPTION 'Restore did not reactivate completion'; END IF;
 DELETE FROM public.circle_feed_posts WHERE id=current_setting('test.challenge_post')::uuid;
 IF EXISTS(SELECT 1 FROM public.circle_weekly_challenge_completions) THEN RAISE EXCEPTION 'Delete left orphan completion'; END IF;
 IF (public.get_circle_weekly_challenge_progress('41000000-0000-0000-0000-000000000102',NULL)->>'earned')::int<>0 THEN RAISE EXCEPTION 'Delete retained badge'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
