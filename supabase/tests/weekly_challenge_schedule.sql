-- Run after 20261219020000_weekly_challenge_schedule.sql in a safe test database.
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


-- Existing/future organizations initialize idempotently and default to disabled.
SELECT public.circle_seed_weekly_challenges('41000000-0000-0000-0000-000000000010');
SELECT public.circle_seed_weekly_challenges('41000000-0000-0000-0000-000000000010');
DO $$ BEGIN
  IF (SELECT count(*) FROM public.circle_weekly_challenges WHERE organization_id='41000000-0000-0000-0000-000000000010')<>5 THEN
    RAISE EXCEPTION 'Seed is not five idempotent missions';
  END IF;
  IF (SELECT enabled FROM public.circle_weekly_challenge_settings WHERE organization_id='41000000-0000-0000-0000-000000000010') THEN
    RAISE EXCEPTION 'Feature enabled before rollout';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.circle_weekly_challenges WHERE organization_id='41000000-0000-0000-0000-000000000010' AND week=1
    AND starts_at=timestamptz '2026-12-20 16:00Z' AND ends_at=timestamptz '2026-12-27 16:00Z') THEN
    RAISE EXCEPTION 'Incorrect Manila boundary';
  END IF;
  IF has_function_privilege('authenticated','public.circle_seed_weekly_challenges(uuid)','EXECUTE')
    OR has_function_privilege('anon','public.get_circle_weekly_challenge_schedule(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Untrusted callers can seed or anonymously read';
  END IF;
END $$;

SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE payload JSONB; rejected BOOLEAN:=false;
BEGIN
  payload:=public.get_circle_weekly_challenge_schedule('41000000-0000-0000-0000-000000000010');
  IF (payload->>'enabled')::boolean OR jsonb_array_length(payload->'challenges')<>0 OR payload->>'serverNow' IS NULL THEN
    RAISE EXCEPTION 'Disabled payload leaked missions or omitted server clock';
  END IF;
  IF EXISTS(SELECT 1 FROM public.circle_weekly_challenges) THEN RAISE EXCEPTION 'Disabled table read leaked missions'; END IF;
  BEGIN
    PERFORM public.set_circle_weekly_challenges_enabled('41000000-0000-0000-0000-000000000010',true);
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Member enabled organization challenges'; END IF;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000001',true);
SET LOCAL ROLE authenticated;
SELECT public.set_circle_weekly_challenges_enabled('41000000-0000-0000-0000-000000000010',true);
RESET ROLE;
-- Draft missions must be excluded by RPC and table policy, including future drafts.
UPDATE public.circle_weekly_challenges SET published=false
 WHERE organization_id='41000000-0000-0000-0000-000000000010' AND week=5;
SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE payload JSONB; rejected BOOLEAN:=false;
BEGIN
  payload:=public.get_circle_weekly_challenge_schedule('41000000-0000-0000-0000-000000000010');
  IF jsonb_array_length(payload->'challenges')<>4 OR (SELECT count(*) FROM public.circle_weekly_challenges)<>4 THEN
    RAISE EXCEPTION 'Visible missions or draft filtering incorrect';
  END IF;
  IF payload->'challenges'->0->>'title'<>'Hello, Circles!'
    OR payload->'challenges'->2->'bibleReference'->>'book'<>'JHN' THEN
    RAISE EXCEPTION 'Mission order or Bible metadata incorrect';
  END IF;
  BEGIN
    UPDATE public.circle_weekly_challenge_settings SET enabled=false;
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Member wrote settings directly'; END IF;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','42000000-0000-0000-0000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE rejected BOOLEAN:=false;
BEGIN
  IF EXISTS(SELECT 1 FROM public.circle_weekly_challenges WHERE organization_id='41000000-0000-0000-0000-000000000010') THEN
    RAISE EXCEPTION 'Cross-tenant table read leaked missions';
  END IF;
  BEGIN
    PERFORM public.get_circle_weekly_challenge_schedule('41000000-0000-0000-0000-000000000010');
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Cross-tenant RPC accepted'; END IF;
  rejected:=false;
  BEGIN
    PERFORM public.set_circle_weekly_challenges_enabled('41000000-0000-0000-0000-000000000010',true);
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Cross-tenant administrator enabled feature'; END IF;
END $$;
RESET ROLE;

-- Disabling the feature immediately hides rows and RPC data again.
SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000001',true);
SET LOCAL ROLE authenticated;
SELECT public.set_circle_weekly_challenges_enabled('41000000-0000-0000-0000-000000000010',false);
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM public.circle_weekly_challenges)
    OR jsonb_array_length(public.get_circle_weekly_challenge_schedule('41000000-0000-0000-0000-000000000010')->'challenges')<>0 THEN
    RAISE EXCEPTION 'Disablement failed';
  END IF;
END $$;
RESET ROLE;
ROLLBACK;
