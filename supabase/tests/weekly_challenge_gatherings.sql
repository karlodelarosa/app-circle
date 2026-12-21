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



SELECT public.circle_seed_weekly_challenges('41000000-0000-0000-0000-000000000010');
UPDATE public.circle_weekly_challenge_settings SET enabled=true WHERE organization_id='41000000-0000-0000-0000-000000000010';
DO $$ DECLARE meeting UUID; linked UUID; second UUID;
BEGIN
 SELECT id INTO second FROM public.circle_weekly_challenges WHERE organization_id='41000000-0000-0000-0000-000000000010' AND week=2;
 INSERT INTO public.circle_gatherings(organization_id,cell_group_id,scope,title,starts_at,ends_at,created_by,assignment_confirmed_at)
 VALUES('41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000201','circle','Challenge gathering','2026-12-23T19:00+08','2026-12-23T21:00+08','41000000-0000-0000-0000-000000000001',now()) RETURNING id,weekly_challenge_id INTO meeting,linked;
 IF linked IS NULL THEN RAISE EXCEPTION 'Gathering did not link challenge'; END IF;
 PERFORM set_config('test.gathering_id',meeting::text,true);
 PERFORM set_config('test.original_challenge',linked::text,true);
 -- Preserve historical association even if someone later changes its date.
 UPDATE public.circle_gatherings SET starts_at='2026-12-30T19:00+08',ends_at='2026-12-30T21:00+08' WHERE id=meeting;
 IF (SELECT weekly_challenge_id FROM public.circle_gatherings WHERE id=meeting) IS DISTINCT FROM (CASE WHEN timestamptz '2026-12-23T21:00+08'<=now() THEN linked ELSE second END) THEN RAISE EXCEPTION 'Reschedule association incorrect'; END IF;
 SELECT weekly_challenge_id INTO linked FROM public.circle_gatherings WHERE id=meeting;
 UPDATE public.circle_gatherings SET status='completed' WHERE id=meeting;
 UPDATE public.circle_gatherings SET starts_at='2027-01-06T19:00+08',ends_at='2027-01-06T21:00+08' WHERE id=meeting;
 IF (SELECT weekly_challenge_id FROM public.circle_gatherings WHERE id=meeting) IS DISTINCT FROM linked THEN RAISE EXCEPTION 'Completed gathering lost historical challenge'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF public.get_circle_gathering_challenge(current_setting('test.gathering_id')::uuid)->>'challengeId' IS NULL THEN RAISE EXCEPTION 'Member cannot view linked challenge'; END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','42000000-0000-0000-0000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE denied BOOLEAN:=false; BEGIN
 BEGIN PERFORM public.get_circle_gathering_challenge(current_setting('test.gathering_id')::uuid); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Cross-tenant gathering association leaked'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
