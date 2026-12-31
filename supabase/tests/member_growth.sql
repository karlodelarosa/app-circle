-- Member growth: XP limits, privacy, quiet activation and one-time notices.
-- Every fixture and state change is rolled back.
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

SELECT public.circle_seed_weekly_challenges('41000000-0000-0000-0000-000000000010');
SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE rejected BOOLEAN:=false; BEGIN
 IF (public.get_circle_member_growth('41000000-0000-0000-0000-000000000102')->>'enabled')::boolean THEN RAISE EXCEPTION 'Growth must start switched off'; END IF;
 BEGIN PERFORM public.set_circle_growth_enabled('41000000-0000-0000-0000-000000000010',true); EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Member enabled growth'; END IF;
 rejected:=false;
 BEGIN PERFORM public.get_circle_growth_enabled('41000000-0000-0000-0000-000000000010'); EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Member read the admin setting'; END IF;
END $$;
RESET ROLE;

-- Week of December 21: two Circle gatherings and one organization gathering, all
-- attended; three ordinary posts; one post from before counting starts.
INSERT INTO public.cell_group_sessions(id,organization_id,cell_group_id,session_date,leader_name,location) VALUES
('41000000-0000-0000-0000-000000000301','41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000201','2026-12-22','Feed Leader','Home'),
('41000000-0000-0000-0000-000000000302','41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000201','2026-12-24','Feed Leader','Home');
INSERT INTO public.cell_group_session_attendees(session_id,person_id) VALUES
('41000000-0000-0000-0000-000000000301','41000000-0000-0000-0000-000000000102'),
('41000000-0000-0000-0000-000000000302','41000000-0000-0000-0000-000000000102');
INSERT INTO public.circle_gatherings(id,organization_id,cell_group_id,scope,title,starts_at,ends_at,attendance_session_id,attendance_saved_at,created_by) VALUES
('41000000-0000-0000-0000-000000000401','41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000201','circle','Tuesday Circle','2026-12-22 19:00+08','2026-12-22 21:00+08','41000000-0000-0000-0000-000000000301',now(),'41000000-0000-0000-0000-000000000002'),
('41000000-0000-0000-0000-000000000402','41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000201','circle','Thursday Circle','2026-12-24 19:00+08','2026-12-24 21:00+08','41000000-0000-0000-0000-000000000302',now(),'41000000-0000-0000-0000-000000000002'),
('41000000-0000-0000-0000-000000000403','41000000-0000-0000-0000-000000000010',NULL,'organization','Everyone','2026-12-26 19:00+08','2026-12-26 21:00+08',NULL,now(),'41000000-0000-0000-0000-000000000002');
INSERT INTO public.circle_gathering_attendance_records(organization_id,gathering_id,person_id,recorded_by) VALUES
('41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000403','41000000-0000-0000-0000-000000000102','41000000-0000-0000-0000-000000000002');
INSERT INTO public.circle_feed_posts(id,organization_id,author_person_id,audience,body,created_at) VALUES
('41000000-0000-0000-0000-000000000500','41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000102','organization','Too early','2026-12-20 23:59+08'),
('41000000-0000-0000-0000-000000000501','41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000102','organization','One','2026-12-21 00:00+08'),
('41000000-0000-0000-0000-000000000502','41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000102','organization','Two','2026-12-22 08:00+08'),
('41000000-0000-0000-0000-000000000503','41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000102','organization','Three','2026-12-23 08:00+08');

SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF public.get_circle_growth_enabled('41000000-0000-0000-0000-000000000010') THEN RAISE EXCEPTION 'Admin setting must start off'; END IF;
 PERFORM public.set_circle_growth_enabled('41000000-0000-0000-0000-000000000010',true);
 IF NOT public.get_circle_growth_enabled('41000000-0000-0000-0000-000000000010') THEN RAISE EXCEPTION 'Admin setting did not turn on'; END IF;
 PERFORM public.set_circle_growth_enabled('41000000-0000-0000-0000-000000000010',false);
 IF public.get_circle_growth_enabled('41000000-0000-0000-0000-000000000010') THEN RAISE EXCEPTION 'Admin setting did not turn off'; END IF;
 PERFORM public.set_circle_growth_enabled('41000000-0000-0000-0000-000000000010',true);
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE growth JSONB; notice JSONB; rejected BOOLEAN:=false; BEGIN
 growth:=public.get_circle_member_growth('41000000-0000-0000-0000-000000000102');
 -- Two of three gatherings (100) and two of three posts (20).
 IF (growth->'own'->>'xp')::int<>120 THEN RAISE EXCEPTION 'Weekly limits or start date wrong: %',growth; END IF;
 IF (growth->>'level')::int<>2 OR (growth->'own'->'nextLevel'->>'xpRequired')::int<>300 THEN RAISE EXCEPTION 'Level wrong: %',growth; END IF;
 IF jsonb_array_length(growth->'own'->'rewards')<>5 THEN RAISE EXCEPTION 'Rewards missing'; END IF;
 notice:=public.claim_circle_growth_notice('41000000-0000-0000-0000-000000000010');
 IF jsonb_array_length(notice->'gains')<>0 OR notice->>'level' IS NOT NULL THEN RAISE EXCEPTION 'Activation was not quiet: %',notice; END IF;
 BEGIN PERFORM 1 FROM public.circle_growth_notices; EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Growth tables are directly readable'; END IF;
 rejected:=false;
 BEGIN PERFORM public.circle_growth_earnings('41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000101'); EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Another member''s activity is readable'; END IF;
 -- New activity: one post, two highlights on one day, and a reflection pair.
 INSERT INTO public.circle_feed_posts(id,organization_id,author_person_id,audience,body) VALUES('41000000-0000-0000-0000-000000000504','41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000102','organization','New');
 PERFORM public.set_circle_bible_highlight('41000000-0000-0000-0000-000000000010','asd','JHN',4,1,'John 4:1','Verse','Copyright',true);
 PERFORM public.set_circle_bible_highlight('41000000-0000-0000-0000-000000000010','asd','JHN',4,2,'John 4:2','Verse','Copyright',true);
 notice:=public.claim_circle_growth_notice('41000000-0000-0000-0000-000000000010');
 IF (SELECT sum((gain->>'xp')::int) FROM jsonb_array_elements(notice->'gains') gain)<>20 THEN RAISE EXCEPTION 'New activity notice wrong: %',notice; END IF;
 IF jsonb_array_length(public.claim_circle_growth_notice('41000000-0000-0000-0000-000000000010')->'gains')<>0 THEN RAISE EXCEPTION 'Notice repeated'; END IF;
 -- Deleting gives XP back quietly; replacing the post does not announce again.
 DELETE FROM public.circle_feed_posts WHERE id='41000000-0000-0000-0000-000000000504';
 IF (public.get_circle_member_growth('41000000-0000-0000-0000-000000000102')->'own'->>'xp')::int<>130 THEN RAISE EXCEPTION 'Deleted post kept its XP'; END IF;
 INSERT INTO public.circle_feed_posts(organization_id,author_person_id,audience,body) VALUES('41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000102','organization','Again');
 IF jsonb_array_length(public.claim_circle_growth_notice('41000000-0000-0000-0000-000000000010')->'gains')<>0 THEN RAISE EXCEPTION 'Replacement post announced twice'; END IF;
END $$;
RESET ROLE;

UPDATE public.circle_gatherings SET status='completed' WHERE id='41000000-0000-0000-0000-000000000401';
-- Moderation removes credit; a challenge adds 100, and reflections 20 per gathering.
UPDATE public.circle_feed_items SET hidden_at=now() WHERE source_id='41000000-0000-0000-0000-000000000501';
INSERT INTO public.circle_gathering_reflections(id,organization_id,gathering_id,author_person_id,body) VALUES
('41000000-0000-0000-0000-000000000601','41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000401','41000000-0000-0000-0000-000000000102','First'),
('41000000-0000-0000-0000-000000000602','41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000401','41000000-0000-0000-0000-000000000102','Second');
INSERT INTO public.circle_feed_posts(id,organization_id,author_person_id,audience,body) VALUES('41000000-0000-0000-0000-000000000505','41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000102','organization','Challenge');
INSERT INTO public.circle_weekly_challenge_completions(organization_id,challenge_id,person_id,participating_circle_id,feed_post_id)
SELECT organization_id,id,'41000000-0000-0000-0000-000000000102','41000000-0000-0000-0000-000000000201','41000000-0000-0000-0000-000000000505' FROM public.circle_weekly_challenges WHERE organization_id='41000000-0000-0000-0000-000000000010' AND week=1;
-- Attendance after activation, recorded out of order across this week.
INSERT INTO public.circle_gatherings(id,organization_id,cell_group_id,scope,title,starts_at,ends_at,attendance_saved_at,created_by) VALUES
('41000000-0000-0000-0000-000000000404','41000000-0000-0000-0000-000000000010',NULL,'organization','Later',now(),now()+interval '2 hours',now(),'41000000-0000-0000-0000-000000000002');
INSERT INTO public.circle_gathering_attendance_records(organization_id,gathering_id,person_id,recorded_by) VALUES
('41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000404','41000000-0000-0000-0000-000000000102','41000000-0000-0000-0000-000000000002');
SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE growth JSONB; notice JSONB; BEGIN
 growth:=public.get_circle_member_growth('41000000-0000-0000-0000-000000000102');
 -- 140 before, post One hidden (post Three takes its place), +20 reflection, +100 challenge, +50 attendance.
 IF (growth->'own'->>'xp')::int<>310 OR (growth->>'level')::int<>3 THEN RAISE EXCEPTION 'Combined XP wrong: %',growth; END IF;
 notice:=public.claim_circle_growth_notice('41000000-0000-0000-0000-000000000010');
 IF (SELECT sum((gain->>'xp')::int) FROM jsonb_array_elements(notice->'gains') gain)<>170 THEN RAISE EXCEPTION 'Combined notice wrong: %',notice; END IF;
 IF NOT notice->'gains' @> '[{"kind":"gathering","title":"Later"}]' THEN RAISE EXCEPTION 'Gathering not named: %',notice; END IF;
 IF (notice->'level'->>'level')::int<>3 OR NOT (notice->'level'->>'hasReward')::boolean THEN RAISE EXCEPTION 'Milestone not announced: %',notice; END IF;
END $$;
RESET ROLE;
-- A leader re-saves the same attendance: rows are replaced, nothing changes.
DELETE FROM public.circle_gathering_attendance_records WHERE gathering_id='41000000-0000-0000-0000-000000000404';
INSERT INTO public.circle_gathering_attendance_records(organization_id,gathering_id,person_id,recorded_by) VALUES
('41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000404','41000000-0000-0000-0000-000000000102','41000000-0000-0000-0000-000000000002');
-- An earlier gathering is recorded afterwards and must be the one named.
INSERT INTO public.circle_gatherings(id,organization_id,cell_group_id,scope,title,starts_at,ends_at,attendance_saved_at,created_by) VALUES
('41000000-0000-0000-0000-000000000405','41000000-0000-0000-0000-000000000010',NULL,'organization','Earlier',now(),now()+interval '2 hours',now(),'41000000-0000-0000-0000-000000000002');
UPDATE public.circle_gatherings SET starts_at=now()-interval '1 microsecond' WHERE id='41000000-0000-0000-0000-000000000405';
UPDATE public.circle_growth_settings SET activated_at=now()-interval '1 second' WHERE organization_id='41000000-0000-0000-0000-000000000010';
INSERT INTO public.circle_gathering_attendance_records(organization_id,gathering_id,person_id,recorded_by) VALUES
('41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000405','41000000-0000-0000-0000-000000000102','41000000-0000-0000-0000-000000000002');
SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE notice JSONB; BEGIN
 notice:=public.claim_circle_growth_notice('41000000-0000-0000-0000-000000000010');
 IF notice->'gains'<>'[{"kind":"gathering","title":"Earlier","xp":50}]'::jsonb OR notice->>'level' IS NOT NULL THEN RAISE EXCEPTION 'Out-of-order attendance notice wrong: %',notice; END IF;
END $$;
RESET ROLE;

-- Another member sees the level without XP; another organization sees nothing.
SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000002',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE growth JSONB; BEGIN
 growth:=public.get_circle_member_growth('41000000-0000-0000-0000-000000000102');
 IF (growth->>'level')::int<>3 OR growth ? 'own' OR growth::text LIKE '%xp%' THEN RAISE EXCEPTION 'XP leaked to another member: %',growth; END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','42000000-0000-0000-0000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE refused INTEGER:=0; BEGIN
 BEGIN PERFORM public.get_circle_member_growth('41000000-0000-0000-0000-000000000102'); EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;
 BEGIN PERFORM public.claim_circle_growth_notice('41000000-0000-0000-0000-000000000010'); EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;
 BEGIN PERFORM public.set_circle_growth_enabled('41000000-0000-0000-0000-000000000010',false); EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;
 BEGIN PERFORM public.get_circle_growth_enabled('41000000-0000-0000-0000-000000000010'); EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;
 IF refused<>4 THEN RAISE EXCEPTION 'Growth crossed organizations'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
