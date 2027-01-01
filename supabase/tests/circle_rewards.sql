-- Run in a migrated test database. All fixtures and changes roll back.
BEGIN;
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
('51000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','reward-admin@example.test','',now(),'{}','{}',now(),now()),
('51000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','reward-member@example.test','',now(),'{}','{}',now(),now()),
('51000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','reward-other@example.test','',now(),'{}','{}',now(),now());
INSERT INTO public.organizations(id,name,slug,plan,status) VALUES
('51000000-0000-0000-0000-000000000010','Reward Test','reward-test','pro','active'),
('51000000-0000-0000-0000-000000000020','Other Reward Test','other-reward-test','pro','active');
INSERT INTO public.subscriptions(organization_id,plan,plan_key,status) VALUES
('51000000-0000-0000-0000-000000000010','pro','pro','active'),
('51000000-0000-0000-0000-000000000020','pro','pro','active');
INSERT INTO public.organization_members(user_id,organization_id,role,status) VALUES
('51000000-0000-0000-0000-000000000001','51000000-0000-0000-0000-000000000010','admin','active');
INSERT INTO public.people(id,organization_id,first_name,last_name,email,birthdate,status,membership_type,evangelism_stage) VALUES
('51000000-0000-0000-0000-000000000102','51000000-0000-0000-0000-000000000010','Reward','Member','reward-member@example.test','1990-01-01','Active','Member','Small Group'),
('51000000-0000-0000-0000-000000000103','51000000-0000-0000-0000-000000000020','Other','Member','reward-other@example.test','1990-01-01','Active','Member','Small Group');
INSERT INTO public.circle_user_links(organization_id,user_id,person_id,status) VALUES
('51000000-0000-0000-0000-000000000010','51000000-0000-0000-0000-000000000002','51000000-0000-0000-0000-000000000102','active'),
('51000000-0000-0000-0000-000000000020','51000000-0000-0000-0000-000000000003','51000000-0000-0000-0000-000000000103','active');

SELECT set_config('request.jwt.claim.sub','51000000-0000-0000-0000-000000000001',true);
SET LOCAL ROLE authenticated;
SELECT public.set_circle_rewards_settings('51000000-0000-0000-0000-000000000010',true,true);
RESET ROLE;
DELETE FROM public.circle_reward_rules WHERE organization_id='51000000-0000-0000-0000-000000000010';
SET LOCAL ROLE authenticated;
SELECT public.save_circle_reward_rule('51000000-0000-0000-0000-000000000010',NULL,false,'{"title":"Tea","description":"A warm cup","kind":"interval","value":1,"active":true}');
SELECT public.save_circle_reward_rule('51000000-0000-0000-0000-000000000010',NULL,false,'{"title":"Book","description":"","kind":"milestone","value":3,"active":true}');
DO $$ BEGIN
  BEGIN
    PERFORM public.save_circle_reward_rule('51000000-0000-0000-0000-000000000010',NULL,false,'{"title":"Bad","description":"","kind":"milestone","value":99,"active":true}');
    RAISE EXCEPTION 'Invalid target accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    PERFORM public.save_circle_reward_rule('51000000-0000-0000-0000-000000000010',NULL,false,'{"title":" ","description":"","kind":"interval","value":0,"active":true}');
    RAISE EXCEPTION 'Invalid reward accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','51000000-0000-0000-0000-000000000002',true);
SET LOCAL ROLE authenticated;
SELECT public.save_circle_reward_rule('51000000-0000-0000-0000-000000000010',NULL,true,'{"title":"Gaming break","description":"30 minutes","kind":"interval","value":1,"active":true}');
DO $$ DECLARE payload JSONB; BEGIN
  payload := public.get_circle_rewards('51000000-0000-0000-0000-000000000010');
  IF jsonb_array_length(payload->'rules') <> 3 OR jsonb_array_length(payload->'earned') <> 0 THEN RAISE EXCEPTION 'Member rules wrong: %', payload; END IF;
  BEGIN
    PERFORM public.get_managed_circle_rewards('51000000-0000-0000-0000-000000000010');
    RAISE EXCEPTION 'Member accessed management';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.save_circle_reward_rule('51000000-0000-0000-0000-000000000010',NULL,false,'{"title":"Unauthorized","description":"","kind":"milestone","value":3,"active":true}');
    RAISE EXCEPTION 'Member created organization reward';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.get_circle_rewards('51000000-0000-0000-0000-000000000020');
    RAISE EXCEPTION 'Cross-organization access allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM 1 FROM public.circle_reward_rules;
    RAISE EXCEPTION 'Direct rule reads allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
-- Change only this fixture's thresholds so one real post skips two levels.
UPDATE public.circle_growth_levels SET xp_required=CASE level WHEN 2 THEN 5 WHEN 3 THEN 10 ELSE xp_required END
 WHERE organization_id='51000000-0000-0000-0000-000000000010';
UPDATE public.circle_reward_rules SET effective_at=now()-interval '1 hour' WHERE organization_id='51000000-0000-0000-0000-000000000010';
INSERT INTO public.circle_feed_posts(id,organization_id,author_person_id,audience,body,created_at)
 VALUES('51000000-0000-0000-0000-000000000301','51000000-0000-0000-0000-000000000010','51000000-0000-0000-0000-000000000102','organization','Today I learned something',now()-interval '1 minute');
SET LOCAL ROLE authenticated;
DO $$ DECLARE payload JSONB; earned_id UUID; BEGIN
  payload := public.get_circle_rewards('51000000-0000-0000-0000-000000000010');
  IF jsonb_array_length(payload->'earned') <> 5 THEN RAISE EXCEPTION 'Skipped/stacked rewards missing: %',payload; END IF;
  earned_id := (payload->'earned'->0->>'id')::uuid;
  PERFORM public.enjoy_circle_reward('51000000-0000-0000-0000-000000000010',earned_id);
  PERFORM public.enjoy_circle_reward('51000000-0000-0000-0000-000000000010',earned_id);
  payload := public.get_circle_rewards('51000000-0000-0000-0000-000000000010');
  IF (SELECT count(*) FROM jsonb_array_elements(payload->'earned') entry WHERE entry->>'enjoyed_at' IS NOT NULL) <> 1 THEN RAISE EXCEPTION 'Enjoy is not idempotent'; END IF;
  -- New milestone at an already reached level must fail.
  BEGIN
    PERFORM public.save_circle_reward_rule('51000000-0000-0000-0000-000000000010',NULL,true,'{"title":"Past","description":"","kind":"milestone","value":2,"active":true}');
    RAISE EXCEPTION 'Past personal milestone allowed';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
RESET ROLE;
DELETE FROM public.circle_feed_posts WHERE id='51000000-0000-0000-0000-000000000301';
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  IF jsonb_array_length(public.get_circle_rewards('51000000-0000-0000-0000-000000000010')->'earned')<>5 THEN RAISE EXCEPTION 'Earned rewards were revoked'; END IF;
END $$;
RESET ROLE;
-- Regaining a deleted source cannot award the same level twice.
INSERT INTO public.circle_feed_posts(id,organization_id,author_person_id,audience,body,created_at)
 VALUES('51000000-0000-0000-0000-000000000301','51000000-0000-0000-0000-000000000010','51000000-0000-0000-0000-000000000102','organization','Regained progress',now()-interval '1 minute');
SET LOCAL ROLE authenticated;
DO $$ DECLARE payload JSONB; personal_rule UUID; BEGIN
 payload:=public.get_circle_rewards('51000000-0000-0000-0000-000000000010');
 IF jsonb_array_length(payload->'earned')<>5 THEN RAISE EXCEPTION 'Regaining levels duplicated rewards'; END IF;
 SELECT (entry->>'id')::uuid INTO personal_rule FROM jsonb_array_elements(payload->'rules') entry WHERE (entry->>'personal')::boolean;
 PERFORM public.save_circle_reward_rule('51000000-0000-0000-0000-000000000010',personal_rule,true,'{"title":"Renamed break","description":"","kind":"interval","value":1,"active":false}');
 payload:=public.get_circle_rewards('51000000-0000-0000-0000-000000000010');
 IF (payload->'earned')::text IS NULL OR payload->'earned' @> '[{"title":"Renamed break"}]'::jsonb THEN RAISE EXCEPTION 'Editing rewrote earned history'; END IF;
END $$;
RESET ROLE;
UPDATE public.circle_growth_levels SET xp_required=20 WHERE organization_id='51000000-0000-0000-0000-000000000010' AND level=4;
INSERT INTO public.circle_feed_posts(id,organization_id,author_person_id,audience,body,created_at)
 VALUES('51000000-0000-0000-0000-000000000302','51000000-0000-0000-0000-000000000010','51000000-0000-0000-0000-000000000102','organization','More progress',now()-interval '30 seconds');
SET LOCAL ROLE authenticated;
DO $$ DECLARE payload JSONB; personal_rule UUID; BEGIN
 payload:=public.get_circle_rewards('51000000-0000-0000-0000-000000000010');
 IF jsonb_array_length(payload->'earned')<>6 THEN RAISE EXCEPTION 'Paused personal rule earned rewards or org reward failed: %',payload; END IF;
 SELECT (entry->>'id')::uuid INTO personal_rule FROM jsonb_array_elements(payload->'rules') entry WHERE (entry->>'personal')::boolean;
 PERFORM public.save_circle_reward_rule('51000000-0000-0000-0000-000000000010',personal_rule,true,'{"title":"Renamed break","description":"","kind":"interval","value":1,"active":true}');
 payload:=public.get_circle_rewards('51000000-0000-0000-0000-000000000010');
 IF jsonb_array_length(payload->'earned')<>6 THEN RAISE EXCEPTION 'Resume awarded progress from pause'; END IF;
 IF NOT payload->'rules' @> '[{"title":"Renamed break","start_level":4,"targets":[5,6]}]'::jsonb THEN RAISE EXCEPTION 'Resume did not restart from current level'; END IF;
END $$;
RESET ROLE;

-- Activity can be recorded late. Its old event date must not erase a new
-- level gain that happens after a reward was configured.
SET LOCAL ROLE authenticated;
SELECT public.save_circle_reward_rule('51000000-0000-0000-0000-000000000010',NULL,true,'{"title":"Late credit treat","description":"","kind":"milestone","value":5,"active":true}');
RESET ROLE;
UPDATE public.circle_growth_levels SET xp_required=30 WHERE organization_id='51000000-0000-0000-0000-000000000010' AND level=5;
INSERT INTO public.circle_bible_highlights(organization_id,person_id,translation,book,chapter,verse,reference,verse_text,copyright,created_at)
 VALUES('51000000-0000-0000-0000-000000000010','51000000-0000-0000-0000-000000000102','niv','JHN',4,1,'John 4:1','Test fixture verse','Test fixture',now()-interval '30 minutes');
SET LOCAL ROLE authenticated;
DO $$ DECLARE payload JSONB; BEGIN
 payload:=public.get_circle_rewards('51000000-0000-0000-0000-000000000010');
 IF NOT payload->'earned' @> '[{"title":"Late credit treat","level":5}]'::jsonb THEN RAISE EXCEPTION 'Late activity failed to award newly gained level: %',payload; END IF;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','51000000-0000-0000-0000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE payload JSONB; BEGIN
  payload := public.get_managed_circle_rewards('51000000-0000-0000-0000-000000000010');
  IF jsonb_array_length(payload->'rules')<>2 OR payload::text LIKE '%Gaming break%' THEN RAISE EXCEPTION 'Private rewards leaked to admin'; END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','51000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN
    PERFORM public.get_managed_circle_rewards('51000000-0000-0000-0000-000000000010');
    RAISE EXCEPTION 'Other organization read rewards';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
UPDATE public.circle_user_links SET status='inactive' WHERE user_id='51000000-0000-0000-0000-000000000002';
SELECT set_config('request.jwt.claim.sub','51000000-0000-0000-0000-000000000002',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN
    PERFORM public.get_circle_rewards('51000000-0000-0000-0000-000000000010');
    RAISE EXCEPTION 'Disabled account read rewards';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
