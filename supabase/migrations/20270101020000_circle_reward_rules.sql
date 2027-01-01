BEGIN;

ALTER TABLE public.circle_growth_settings ADD COLUMN personal_rewards_enabled BOOLEAN NOT NULL DEFAULT true;
CREATE TABLE public.circle_reward_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  person_id UUID REFERENCES public.people(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description)<=300),
  kind TEXT NOT NULL CHECK (kind IN ('interval','milestone')),
  value INTEGER NOT NULL CHECK (value BETWEEN 1 AND 100),
  start_level INTEGER NOT NULL CHECK (start_level BETWEEN 1 AND 100),
  active BOOLEAN NOT NULL DEFAULT true,
  effective_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX circle_reward_rules_org_idx ON public.circle_reward_rules(organization_id,person_id);
CREATE TABLE public.circle_reward_progress (
  rule_id UUID NOT NULL REFERENCES public.circle_reward_rules(id) ON DELETE CASCADE,
  person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
  highest_level INTEGER NOT NULL,
  PRIMARY KEY(rule_id,person_id)
);
CREATE TABLE public.circle_earned_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
  rule_id UUID NOT NULL REFERENCES public.circle_reward_rules(id) ON DELETE CASCADE,
  level INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  personal BOOLEAN NOT NULL,
  earned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  enjoyed_at TIMESTAMPTZ,
  UNIQUE(rule_id,person_id,level)
);
CREATE INDEX circle_earned_rewards_owner_idx ON public.circle_earned_rewards(organization_id,person_id);
ALTER TABLE public.circle_reward_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.circle_reward_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.circle_earned_rewards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.circle_reward_rules, public.circle_reward_progress, public.circle_earned_rewards FROM PUBLIC,anon,authenticated;

-- Preserve existing configured recognition rewards as editable organization rules.
INSERT INTO public.circle_reward_rules(organization_id,title,description,kind,value,start_level,active,effective_at)
 SELECT reward.organization_id,reward.title,reward.description,'milestone',reward.level,1,reward.active,setting.counts_from
 FROM public.circle_milestone_rewards reward JOIN public.circle_growth_settings setting ON setting.organization_id=reward.organization_id;

-- These helpers are owner-only. Public RPCs authorize and serialize per org
-- before calling them. No client can supply a member identity or their level.
CREATE FUNCTION public.circle_reward_member_level(p_org UUID,p_person UUID,p_before TIMESTAMPTZ DEFAULT NULL)
RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.circle_growth_level(p_org,coalesce(sum(xp),0)::int)
 FROM public.circle_growth_earnings(p_org,p_person) WHERE p_before IS NULL OR earned_at<p_before;
$$;
CREATE FUNCTION public.circle_settle_reward_rule(p_rule UUID,p_person UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rule public.circle_reward_rules%ROWTYPE; reached INTEGER; known INTEGER;
BEGIN
 SELECT * INTO rule FROM public.circle_reward_rules WHERE id=p_rule;
 IF NOT rule.active OR (rule.person_id IS NOT NULL AND rule.person_id<>p_person) THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.circle_growth_settings WHERE organization_id=rule.organization_id AND enabled) THEN RETURN; END IF;
 reached:=public.circle_reward_member_level(rule.organization_id,p_person);
 known:=greatest(rule.start_level,coalesce(
  (SELECT highest_level FROM public.circle_reward_progress WHERE rule_id=p_rule AND person_id=p_person),
  public.circle_reward_member_level(rule.organization_id,p_person,rule.effective_at)));
 INSERT INTO public.circle_earned_rewards(organization_id,person_id,rule_id,level,title,description,personal)
 SELECT rule.organization_id,p_person,p_rule,ladder.level,rule.title,rule.description,rule.person_id IS NOT NULL
 FROM public.circle_growth_levels ladder
 WHERE ladder.organization_id=rule.organization_id AND ladder.level>known AND ladder.level<=reached
  AND CASE WHEN rule.kind='milestone' THEN ladder.level=rule.value ELSE (ladder.level-rule.start_level)%rule.value=0 END
 ON CONFLICT(rule_id,person_id,level) DO NOTHING;
 INSERT INTO public.circle_reward_progress(rule_id,person_id,highest_level) VALUES(p_rule,p_person,greatest(known,reached))
 ON CONFLICT(rule_id,person_id) DO UPDATE SET highest_level=greatest(circle_reward_progress.highest_level,excluded.highest_level);
END;
$$;
CREATE FUNCTION public.circle_settle_org_rewards(p_org UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE entry RECORD;
BEGIN
 FOR entry IN SELECT rule.id,link.person_id FROM public.circle_reward_rules rule
  JOIN public.circle_user_links link ON link.organization_id=rule.organization_id AND link.status='active'
   AND (rule.person_id IS NULL OR rule.person_id=link.person_id)
  WHERE rule.organization_id=p_org AND rule.active
 LOOP PERFORM public.circle_settle_reward_rule(entry.id,entry.person_id); END LOOP;
END;
$$;
-- Snapshot actual current progress when a rule starts. Event dates can be
-- older than insertion dates (for example late attendance); recomputing a
-- historical baseline on every read would wrongly exclude those new gains.
CREATE FUNCTION public.circle_initialize_reward_progress(p_rule UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.circle_reward_progress(rule_id,person_id,highest_level)
 SELECT rule.id,link.person_id,public.circle_reward_member_level(rule.organization_id,link.person_id)
 FROM public.circle_reward_rules rule JOIN public.circle_user_links link
  ON link.organization_id=rule.organization_id AND link.status='active'
   AND (rule.person_id IS NULL OR rule.person_id=link.person_id)
 WHERE rule.id=p_rule
 ON CONFLICT(rule_id,person_id) DO UPDATE SET highest_level=greatest(circle_reward_progress.highest_level,excluded.highest_level);
END;
$$;
CREATE FUNCTION public.circle_reward_link_initialize()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.status='active' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended('circle-rewards:'||NEW.organization_id,0));
  INSERT INTO public.circle_reward_progress(rule_id,person_id,highest_level)
  SELECT rule.id,NEW.person_id,public.circle_reward_member_level(NEW.organization_id,NEW.person_id)
  FROM public.circle_reward_rules rule WHERE rule.organization_id=NEW.organization_id AND (rule.person_id IS NULL OR rule.person_id=NEW.person_id)
  ON CONFLICT(rule_id,person_id) DO UPDATE SET highest_level=greatest(circle_reward_progress.highest_level,excluded.highest_level);
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER circle_reward_link_progress AFTER INSERT OR UPDATE OF status,person_id,organization_id ON public.circle_user_links
 FOR EACH ROW EXECUTE FUNCTION public.circle_reward_link_initialize();

CREATE FUNCTION public.circle_reward_rules_json(p_org UUID,p_person UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',rule.id,'title',rule.title,'description',rule.description,
  'kind',rule.kind,'value',rule.value,'start_level',rule.start_level,'active',rule.active,'personal',rule.person_id IS NOT NULL,
  'highest_level',greatest(rule.start_level,coalesce((SELECT highest_level FROM public.circle_reward_progress WHERE rule_id=rule.id AND person_id=p_person),1)),
  'targets',coalesce((SELECT jsonb_agg(ladder.level ORDER BY ladder.level) FROM public.circle_growth_levels ladder
   WHERE ladder.organization_id=p_org AND ladder.level>rule.start_level
    AND CASE WHEN rule.kind='milestone' THEN ladder.level=rule.value ELSE (ladder.level-rule.start_level)%rule.value=0 END),'[]'::jsonb))
 ORDER BY rule.person_id NULLS FIRST,rule.title,rule.id),'[]'::jsonb)
 FROM public.circle_reward_rules rule WHERE rule.organization_id=p_org AND (rule.person_id IS NULL OR rule.person_id=p_person);
$$;
-- Keep the original member-growth response compatible with the shipped app.
-- Combine overlapping org rules into one display row per level; the new ledger
-- still tracks each reward separately.
CREATE FUNCTION public.circle_project_reward_milestones(p_org UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 DELETE FROM public.circle_milestone_rewards WHERE organization_id=p_org;
 INSERT INTO public.circle_milestone_rewards(organization_id,level,title,description)
 SELECT p_org,ladder.level,left(string_agg(rule.title,' + ' ORDER BY rule.title),80),
  coalesce(left(string_agg(nullif(rule.description,''), E'\n' ORDER BY rule.title),300),'')
 FROM public.circle_growth_levels ladder JOIN public.circle_reward_rules rule ON rule.organization_id=ladder.organization_id
  AND rule.person_id IS NULL AND rule.active AND ladder.level>rule.start_level
  AND CASE WHEN rule.kind='milestone' THEN ladder.level=rule.value ELSE (ladder.level-rule.start_level)%rule.value=0 END
 WHERE ladder.organization_id=p_org GROUP BY ladder.level;
END;
$$;

CREATE FUNCTION public.get_managed_circle_rewards(p_organization_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.circle_is_org_admin(p_organization_id) OR NOT public.circle_org_enabled(p_organization_id) THEN
  RAISE EXCEPTION 'Active organization administrator access required' USING ERRCODE='42501';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('circle-rewards:'||p_organization_id,0));
 PERFORM public.circle_seed_growth(p_organization_id);
 RETURN jsonb_build_object('enabled',coalesce((SELECT enabled FROM public.circle_growth_settings WHERE organization_id=p_organization_id),false),
  'personal_enabled',coalesce((SELECT personal_rewards_enabled FROM public.circle_growth_settings WHERE organization_id=p_organization_id),true),
  'levels',coalesce((SELECT jsonb_agg(jsonb_build_object('level',level,'title',title,'xp_required',xp_required) ORDER BY level) FROM public.circle_growth_levels WHERE organization_id=p_organization_id),'[]'::jsonb),
  'rules',public.circle_reward_rules_json(p_organization_id));
END;
$$;
-- The legacy seed helper must not recreate recognition placeholders after an
-- administrator has replaced or paused them through the new rule system.
CREATE OR REPLACE FUNCTION public.circle_seed_growth(p_organization_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE first_setup BOOLEAN;
BEGIN
 first_setup:=NOT EXISTS(SELECT 1 FROM public.circle_growth_settings WHERE organization_id=p_organization_id);
 INSERT INTO public.circle_growth_settings(organization_id) VALUES(p_organization_id) ON CONFLICT DO NOTHING;
 INSERT INTO public.circle_growth_levels(organization_id,level,title,xp_required)
 SELECT p_organization_id,seed.level,seed.title,seed.xp FROM (VALUES
  (1,'Getting Started',0),(2,'Taking Root',100),(3,'Growing Together',300),
  (4,'Branching Out',600),(5,'Bearing Fruit',1000),(6,'Standing Firm',1500)) AS seed(level,title,xp)
 ON CONFLICT DO NOTHING;
 IF first_setup THEN
  INSERT INTO public.circle_reward_rules(organization_id,title,description,kind,value,start_level)
  SELECT p_organization_id,'Level '||level,'Recognition for reaching '||title||'.','milestone',level,1
   FROM public.circle_growth_levels WHERE organization_id=p_organization_id AND level>1;
  PERFORM public.circle_project_reward_milestones(p_organization_id);
 END IF;
END;
$$;
CREATE OR REPLACE FUNCTION public.set_circle_growth_enabled(p_organization_id UUID,p_enabled BOOLEAN)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE was_enabled BOOLEAN; rule RECORD;
BEGIN
 IF auth.uid() IS NULL OR NOT public.circle_is_org_admin(p_organization_id) OR NOT public.circle_org_enabled(p_organization_id) THEN
  RAISE EXCEPTION 'Organization administrator access required' USING ERRCODE='42501'; END IF;
 IF p_enabled IS NULL THEN RAISE EXCEPTION 'Choose whether levels are enabled' USING ERRCODE='23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('circle-rewards:'||p_organization_id,0));
 PERFORM public.circle_seed_growth(p_organization_id);
 SELECT enabled INTO was_enabled FROM public.circle_growth_settings WHERE organization_id=p_organization_id;
 PERFORM public.circle_settle_org_rewards(p_organization_id);
 UPDATE public.circle_growth_settings SET enabled=p_enabled,
  activated_at=CASE WHEN p_enabled AND NOT was_enabled THEN now() ELSE activated_at END WHERE organization_id=p_organization_id;
 IF p_enabled AND NOT was_enabled THEN
  UPDATE public.circle_reward_rules SET effective_at=now() WHERE organization_id=p_organization_id;
  FOR rule IN SELECT id FROM public.circle_reward_rules WHERE organization_id=p_organization_id
  LOOP PERFORM public.circle_initialize_reward_progress(rule.id); END LOOP;
 END IF;
END;
$$;

CREATE FUNCTION public.set_circle_rewards_settings(p_organization_id UUID,p_enabled BOOLEAN,p_personal_enabled BOOLEAN)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.circle_is_org_admin(p_organization_id) OR NOT public.circle_org_enabled(p_organization_id) THEN
  RAISE EXCEPTION 'Active organization administrator access required' USING ERRCODE='42501';
 END IF;
 IF p_enabled IS NULL OR p_personal_enabled IS NULL THEN RAISE EXCEPTION 'Choose reward settings' USING ERRCODE='23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('circle-rewards:'||p_organization_id,0));
 PERFORM public.set_circle_growth_enabled(p_organization_id,p_enabled);
 UPDATE public.circle_growth_settings SET personal_rewards_enabled=p_personal_enabled WHERE organization_id=p_organization_id;

END;
$$;
CREATE FUNCTION public.save_circle_reward_rule(p_organization_id UUID,p_rule_id UUID,p_personal BOOLEAN,p_reward JSONB)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor UUID; rule public.circle_reward_rules%ROWTYPE; result UUID; baseline INTEGER; target INTEGER; member RECORD;
BEGIN
 IF auth.uid() IS NULL OR NOT public.circle_org_enabled(p_organization_id) OR p_personal IS NULL THEN
  RAISE EXCEPTION 'Active organization access required' USING ERRCODE='42501'; END IF;
 actor:=public.circle_current_person_id(p_organization_id);
 IF (p_personal AND (actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.people WHERE id=actor AND organization_id=p_organization_id AND lower(status)='active')))
  OR (NOT p_personal AND NOT public.circle_is_org_admin(p_organization_id)) THEN
  RAISE EXCEPTION 'Reward owner or organization administrator access required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('circle-rewards:'||p_organization_id,0));
 IF p_personal AND NOT EXISTS(SELECT 1 FROM public.circle_growth_settings WHERE organization_id=p_organization_id AND enabled AND personal_rewards_enabled) THEN
  RAISE EXCEPTION 'Personal reward creation is turned off' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_reward) IS DISTINCT FROM 'object' OR jsonb_typeof(p_reward->'title') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_reward->'description') IS DISTINCT FROM 'string'
  OR char_length(btrim(p_reward->>'title')) NOT BETWEEN 1 AND 80 OR char_length(p_reward->>'description')>300
  OR coalesce(p_reward->>'kind','') NOT IN ('interval','milestone')
  OR jsonb_typeof(p_reward->'value') IS DISTINCT FROM 'number' OR (p_reward->>'value') !~ '^[1-9][0-9]{0,2}$'
  OR jsonb_typeof(p_reward->'active') IS DISTINCT FROM 'boolean' THEN
  RAISE EXCEPTION 'Provide a name, notes, trigger, whole-number target and active status' USING ERRCODE='23514'; END IF;
 target:=(p_reward->>'value')::int;
 IF target>100 OR (p_reward->>'kind'='milestone' AND NOT EXISTS(SELECT 1 FROM public.circle_growth_levels WHERE organization_id=p_organization_id AND level=target)) THEN
  RAISE EXCEPTION 'Choose a valid level or interval' USING ERRCODE='23514'; END IF;
 IF p_rule_id IS NOT NULL THEN
  SELECT * INTO rule FROM public.circle_reward_rules WHERE id=p_rule_id AND organization_id=p_organization_id
   AND ((p_personal AND person_id=actor) OR (NOT p_personal AND person_id IS NULL)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reward not found' USING ERRCODE='P0002'; END IF;
  -- Settle the previous schedule before changing its text, timing or status.
  FOR member IN SELECT person_id FROM public.circle_user_links WHERE organization_id=p_organization_id AND status='active'
   AND (NOT p_personal OR person_id=actor)
  LOOP PERFORM public.circle_settle_reward_rule(rule.id,member.person_id); END LOOP;
 END IF;
 baseline:=CASE WHEN p_personal THEN public.circle_reward_member_level(p_organization_id,actor) ELSE 1 END;
 -- Pausing an existing rule remains possible after its final milestone.
 IF (p_reward->>'active')::boolean AND NOT EXISTS(SELECT 1 FROM public.circle_growth_levels WHERE organization_id=p_organization_id AND level>baseline
  AND CASE WHEN p_reward->>'kind'='milestone' THEN level=target ELSE (level-baseline)%target=0 END) THEN
  RAISE EXCEPTION 'Choose a future target within your organization''s configured levels' USING ERRCODE='23514'; END IF;
 IF p_rule_id IS NULL THEN
  IF (SELECT count(*) FROM public.circle_reward_rules WHERE organization_id=p_organization_id AND person_id IS NOT DISTINCT FROM CASE WHEN p_personal THEN actor ELSE NULL END)>=50 THEN
   RAISE EXCEPTION 'Use no more than 50 reward rules' USING ERRCODE='23514'; END IF;
  INSERT INTO public.circle_reward_rules(organization_id,person_id,title,description,kind,value,start_level,active)
   VALUES(p_organization_id,CASE WHEN p_personal THEN actor ELSE NULL END,btrim(p_reward->>'title'),btrim(p_reward->>'description'),p_reward->>'kind',target,baseline,(p_reward->>'active')::boolean)
   RETURNING id INTO result;
 ELSE
  UPDATE public.circle_reward_rules SET title=btrim(p_reward->>'title'),description=btrim(p_reward->>'description'),kind=p_reward->>'kind',value=target,
   start_level=baseline,active=(p_reward->>'active')::boolean,effective_at=now() WHERE id=p_rule_id RETURNING id INTO result;
 END IF;
 PERFORM public.circle_initialize_reward_progress(result);
 IF NOT p_personal THEN PERFORM public.circle_project_reward_milestones(p_organization_id); END IF;
 RETURN result;
END;
$$;
CREATE FUNCTION public.get_circle_rewards(p_organization_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor UUID; rule RECORD; current_level INTEGER;
BEGIN
 actor:=public.circle_current_person_id(p_organization_id);
 IF auth.uid() IS NULL OR actor IS NULL OR NOT public.circle_org_enabled(p_organization_id)
  OR NOT EXISTS(SELECT 1 FROM public.people WHERE id=actor AND organization_id=p_organization_id AND lower(status)='active') THEN
  RAISE EXCEPTION 'An active member account is required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('circle-rewards:'||p_organization_id,0));
 FOR rule IN SELECT id FROM public.circle_reward_rules WHERE organization_id=p_organization_id AND (person_id IS NULL OR person_id=actor) AND active
 LOOP PERFORM public.circle_settle_reward_rule(rule.id,actor); END LOOP;
 current_level:=public.circle_reward_member_level(p_organization_id,actor);
 RETURN jsonb_build_object('enabled',coalesce((SELECT enabled FROM public.circle_growth_settings WHERE organization_id=p_organization_id),false),
  'personal_enabled',coalesce((SELECT personal_rewards_enabled FROM public.circle_growth_settings WHERE organization_id=p_organization_id),true),
  'level',current_level,'levels',coalesce((SELECT jsonb_agg(level ORDER BY level) FROM public.circle_growth_levels WHERE organization_id=p_organization_id),'[]'::jsonb),
  'rules',public.circle_reward_rules_json(p_organization_id,actor),
  'earned',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'rule_id',rule_id,'level',level,'title',title,'description',description,'personal',personal,'earned_at',earned_at,'enjoyed_at',enjoyed_at) ORDER BY earned_at DESC,level DESC,id)
   FROM public.circle_earned_rewards WHERE organization_id=p_organization_id AND person_id=actor),'[]'::jsonb));
END;
$$;
CREATE FUNCTION public.enjoy_circle_reward(p_organization_id UUID,p_reward_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor UUID;
BEGIN
 actor:=public.circle_current_person_id(p_organization_id);
 IF auth.uid() IS NULL OR actor IS NULL OR NOT public.circle_org_enabled(p_organization_id)
  OR NOT EXISTS(SELECT 1 FROM public.people WHERE id=actor AND organization_id=p_organization_id AND lower(status)='active') THEN
  RAISE EXCEPTION 'An active member account is required' USING ERRCODE='42501'; END IF;
 UPDATE public.circle_earned_rewards SET enjoyed_at=coalesce(enjoyed_at,now()) WHERE id=p_reward_id AND organization_id=p_organization_id AND person_id=actor;
 IF NOT FOUND THEN RAISE EXCEPTION 'Earned reward not found' USING ERRCODE='P0002'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.circle_initialize_reward_progress(UUID),public.circle_reward_link_initialize() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.circle_reward_member_level(UUID,UUID,TIMESTAMPTZ),public.circle_settle_reward_rule(UUID,UUID),public.circle_settle_org_rewards(UUID),public.circle_reward_rules_json(UUID,UUID),public.circle_project_reward_milestones(UUID) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.get_managed_circle_rewards(UUID),public.set_circle_rewards_settings(UUID,BOOLEAN,BOOLEAN),public.save_circle_reward_rule(UUID,UUID,BOOLEAN,JSONB),public.get_circle_rewards(UUID),public.enjoy_circle_reward(UUID,UUID) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_managed_circle_rewards(UUID),public.set_circle_rewards_settings(UUID,BOOLEAN,BOOLEAN),public.save_circle_reward_rule(UUID,UUID,BOOLEAN,JSONB),public.get_circle_rewards(UUID),public.enjoy_circle_reward(UUID,UUID) TO authenticated;
COMMIT;
