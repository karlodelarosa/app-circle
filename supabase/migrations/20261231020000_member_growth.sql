BEGIN;
-- Levels, XP, recognition rewards and quiet notices. XP is never stored: it is
-- derived from activity that already exists, so re-saved attendance cannot double
-- count and deleted or moderated posts give their credit back.
CREATE TABLE public.circle_growth_settings (
  organization_id UUID PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT false,
  counts_from TIMESTAMPTZ NOT NULL DEFAULT '2026-12-21 00:00:00+08',
  -- Activity before this instant earns XP silently, so switching on is quiet.
  activated_at TIMESTAMPTZ
);
CREATE TABLE public.circle_growth_levels (
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 100),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 60),
  xp_required INTEGER NOT NULL CHECK (xp_required >= 0),
  PRIMARY KEY (organization_id, level),
  UNIQUE (organization_id, xp_required),
  CHECK ((level = 1) = (xp_required = 0))
);
CREATE TABLE public.circle_milestone_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  level INTEGER NOT NULL,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 300),
  active BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (organization_id, level),
  FOREIGN KEY (organization_id, level) REFERENCES public.circle_growth_levels(organization_id, level) ON DELETE CASCADE
);
CREATE TABLE public.circle_growth_notices (
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
  notice_key TEXT NOT NULL,
  source_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, person_id, notice_key)
);
-- Clients only use the functions below; no table is directly readable.
ALTER TABLE public.circle_growth_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.circle_growth_levels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.circle_milestone_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.circle_growth_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.circle_growth_settings,public.circle_growth_levels,public.circle_milestone_rewards,public.circle_growth_notices FROM PUBLIC,anon,authenticated;

CREATE INDEX IF NOT EXISTS circle_feed_posts_author_idx ON public.circle_feed_posts(author_person_id,created_at);
CREATE INDEX IF NOT EXISTS circle_gathering_attendance_member_idx ON public.circle_gathering_attendance_records(person_id) WHERE person_id IS NOT NULL;

-- One row per credited activity, after weekly limits. notice_key names the weekly
-- slot, so replacing a post or re-saving attendance is not announced twice.
CREATE FUNCTION public.circle_growth_earnings(p_organization_id UUID,p_person_id UUID)
RETURNS TABLE(notice_key TEXT,source_key TEXT,bucket TEXT,kind TEXT,title TEXT,xp INTEGER,earned_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH setting AS (
  SELECT counts_from FROM public.circle_growth_settings WHERE organization_id=p_organization_id
 ), activity AS (
  SELECT 'gathering' AS kind,gathering.id::text AS source,gathering.title,gathering.starts_at AS happened_at
  FROM public.circle_gatherings gathering
  WHERE gathering.organization_id=p_organization_id AND gathering.status<>'cancelled'
   AND gathering.attendance_saved_at IS NOT NULL AND gathering.starts_at<=now()
   AND (EXISTS(SELECT 1 FROM public.circle_gathering_attendance_records record WHERE gathering.scope='organization' AND record.gathering_id=gathering.id AND record.person_id=p_person_id)
    OR EXISTS(SELECT 1 FROM public.cell_group_session_attendees attendee WHERE gathering.scope='circle' AND attendee.session_id=gathering.attendance_session_id AND attendee.person_id=p_person_id))
  UNION ALL
  SELECT 'reflection',first_reflection.gathering_id::text,NULL,first_reflection.created_at FROM (
   SELECT DISTINCT ON (reflection.gathering_id) reflection.gathering_id,reflection.created_at
   FROM public.circle_gathering_reflections reflection
   JOIN public.circle_feed_items item ON item.source_type='reflection' AND item.source_id=reflection.id AND item.hidden_at IS NULL
   WHERE reflection.organization_id=p_organization_id AND reflection.author_person_id=p_person_id
   ORDER BY reflection.gathering_id,reflection.created_at,reflection.id
  ) first_reflection
  UNION ALL
  SELECT 'highlight',(highlight.created_at AT TIME ZONE 'Asia/Manila')::date::text,NULL,min(highlight.created_at)
  FROM public.circle_bible_highlights highlight
  LEFT JOIN public.circle_feed_items item ON item.source_type='post' AND item.source_id=highlight.feed_post_id
  WHERE highlight.organization_id=p_organization_id AND highlight.person_id=p_person_id AND item.hidden_at IS NULL
  GROUP BY 2
  UNION ALL
  SELECT 'post',post.id::text,NULL,post.created_at
  FROM public.circle_feed_posts post
  JOIN public.circle_feed_items item ON item.source_type='post' AND item.source_id=post.id AND item.hidden_at IS NULL
  WHERE post.organization_id=p_organization_id AND post.author_person_id=p_person_id
   AND NOT EXISTS(SELECT 1 FROM public.circle_weekly_challenge_completions completion WHERE completion.feed_post_id=post.id)
   AND NOT EXISTS(SELECT 1 FROM public.circle_bible_highlights highlight WHERE highlight.feed_post_id=post.id)
 ), limits(kind,xp,weekly) AS (
  VALUES ('gathering',50,2),('reflection',20,2),('highlight',10,3),('post',10,2)
 ), slotted AS (
  SELECT activity.*,limits.xp,limits.weekly,
   activity.kind||':'||to_char(date_trunc('week',activity.happened_at AT TIME ZONE 'Asia/Manila'),'YYYY-MM-DD') AS bucket,
   row_number() OVER (PARTITION BY activity.kind,date_trunc('week',activity.happened_at AT TIME ZONE 'Asia/Manila') ORDER BY activity.happened_at,activity.source) AS slot
  FROM activity JOIN limits USING(kind) CROSS JOIN setting WHERE activity.happened_at>=setting.counts_from
 )
 SELECT bucket||':'||slot,slotted.kind||':'||slotted.source,slotted.bucket,slotted.kind,slotted.title,slotted.xp,slotted.happened_at FROM slotted WHERE slot<=weekly
 UNION ALL
 SELECT 'challenge:'||challenge.id,'challenge:'||challenge.id,'challenge:'||challenge.id,'challenge',challenge.title,100,completion.completed_at
 FROM public.circle_weekly_challenge_completions completion
 JOIN public.circle_weekly_challenges challenge ON challenge.id=completion.challenge_id AND challenge.published
 JOIN public.circle_feed_items item ON item.source_type='post' AND item.source_id=completion.feed_post_id AND item.hidden_at IS NULL
 CROSS JOIN setting
 WHERE completion.organization_id=p_organization_id AND completion.person_id=p_person_id AND completion.completed_at>=setting.counts_from;
$$;
REVOKE ALL ON FUNCTION public.circle_growth_earnings(UUID,UUID) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.circle_growth_level(p_organization_id UUID,p_xp INTEGER)
RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(max(level),1) FROM public.circle_growth_levels WHERE organization_id=p_organization_id AND xp_required<=p_xp;
$$;
REVOKE ALL ON FUNCTION public.circle_growth_level(UUID,INTEGER) FROM PUBLIC,anon,authenticated;

-- Other members see a level and title only. Exact XP could reveal attendance,
-- which only leaders may read, so it is returned to its owner alone.
CREATE FUNCTION public.get_circle_member_growth(p_person_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE organization UUID; total INTEGER; current_level INTEGER; result JSONB;
BEGIN
 SELECT organization_id INTO organization FROM public.people WHERE id=p_person_id;
 IF auth.uid() IS NULL OR organization IS NULL OR NOT public.circle_has_active_org_access(organization)
  OR NOT EXISTS(SELECT 1 FROM public.circle_user_links WHERE organization_id=organization AND person_id=p_person_id AND status='active') THEN
  RAISE EXCEPTION 'Profile access required' USING ERRCODE='42501';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.circle_growth_settings WHERE organization_id=organization AND enabled) THEN RETURN jsonb_build_object('enabled',false); END IF;
 SELECT coalesce(sum(xp),0) INTO total FROM public.circle_growth_earnings(organization,p_person_id);
 current_level:=public.circle_growth_level(organization,total);
 result:=jsonb_build_object('enabled',true,'level',current_level,
  'title',(SELECT title FROM public.circle_growth_levels WHERE organization_id=organization AND level=current_level));
 IF p_person_id IS DISTINCT FROM public.circle_current_person_id(organization) THEN RETURN result; END IF;
 RETURN result||jsonb_build_object('own',jsonb_build_object('xp',total,'challengeXp',100,
  'nextLevel',(SELECT jsonb_build_object('level',level,'xpRequired',xp_required) FROM public.circle_growth_levels WHERE organization_id=organization AND xp_required>total ORDER BY xp_required LIMIT 1),
  'rewards',coalesce((SELECT jsonb_agg(jsonb_build_object('level',level,'title',title,'description',description) ORDER BY level) FROM public.circle_milestone_rewards WHERE organization_id=organization AND active),'[]'::jsonb)));
END;
$$;
REVOKE ALL ON FUNCTION public.get_circle_member_growth(UUID) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_circle_member_growth(UUID) TO authenticated;

-- Returns what the caller has not been told yet and marks it told in the same
-- transaction, so two open devices cannot both announce it.
CREATE FUNCTION public.claim_circle_growth_notice(p_organization_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor UUID; setting public.circle_growth_settings%ROWTYPE; gains JSONB; reached INTEGER; known INTEGER; milestone JSONB;
BEGIN
 actor:=public.circle_current_person_id(p_organization_id);
 IF auth.uid() IS NULL OR actor IS NULL OR NOT public.circle_has_active_org_access(p_organization_id) THEN
  RAISE EXCEPTION 'An active member account is required' USING ERRCODE='42501';
 END IF;
 SELECT * INTO setting FROM public.circle_growth_settings WHERE organization_id=p_organization_id;
 IF NOT coalesce(setting.enabled,false) THEN RETURN jsonb_build_object('gains','[]'::jsonb,'level',NULL); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('circle-growth:'||p_organization_id::text||':'||actor::text,0));
 WITH earned AS MATERIALIZED (
  SELECT * FROM public.circle_growth_earnings(p_organization_id,actor) earning WHERE earning.earned_at>=setting.activated_at
 ), slots AS (
  SELECT earned.*,row_number() OVER (PARTITION BY bucket ORDER BY earned_at,earned.notice_key) AS place FROM earned
  WHERE NOT EXISTS(SELECT 1 FROM public.circle_growth_notices told WHERE told.organization_id=p_organization_id AND told.person_id=actor AND told.notice_key=earned.notice_key)
 ), sources AS (
  -- Attendance can be recorded out of order; name the activity not yet mentioned.
  SELECT earned.bucket,earned.source_key,earned.title,row_number() OVER (PARTITION BY bucket ORDER BY earned_at,earned.notice_key) AS place FROM earned
  WHERE NOT EXISTS(SELECT 1 FROM public.circle_growth_notices told WHERE told.organization_id=p_organization_id AND told.person_id=actor AND told.source_key=earned.source_key)
 ), fresh AS (
  SELECT slots.notice_key,coalesce(sources.source_key,slots.source_key) AS source_key,slots.kind,
   CASE WHEN sources.source_key IS NULL THEN slots.title ELSE sources.title END AS title,slots.xp,slots.earned_at
  FROM slots LEFT JOIN sources USING(bucket,place)
 ), told AS (
  INSERT INTO public.circle_growth_notices(organization_id,person_id,notice_key,source_key)
  SELECT p_organization_id,actor,fresh.notice_key,fresh.source_key FROM fresh ON CONFLICT DO NOTHING
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('kind',kind,'title',title,'xp',xp) ORDER BY earned_at),'[]'::jsonb) INTO gains FROM fresh;

 SELECT public.circle_growth_level(p_organization_id,coalesce(sum(xp),0)::int),
  public.circle_growth_level(p_organization_id,coalesce(sum(xp) FILTER (WHERE earned_at<setting.activated_at),0)::int)
  INTO reached,known FROM public.circle_growth_earnings(p_organization_id,actor);
 SELECT greatest(known,coalesce(max(split_part(notice_key,':',2)::int),1)) INTO known FROM public.circle_growth_notices
  WHERE organization_id=p_organization_id AND person_id=actor AND notice_key LIKE 'level:%';
 IF reached>known THEN
  INSERT INTO public.circle_growth_notices(organization_id,person_id,notice_key,source_key)
   VALUES(p_organization_id,actor,'level:'||reached,'level:'||reached) ON CONFLICT DO NOTHING;
  SELECT jsonb_build_object('level',level_row.level,'title',level_row.title,'hasReward',EXISTS(
   SELECT 1 FROM public.circle_milestone_rewards reward WHERE reward.organization_id=p_organization_id AND reward.level=level_row.level AND reward.active))
   INTO milestone FROM public.circle_growth_levels level_row WHERE level_row.organization_id=p_organization_id AND level_row.level=reached;
 END IF;
 RETURN jsonb_build_object('gains',gains,'level',milestone);
END;
$$;
REVOKE ALL ON FUNCTION public.claim_circle_growth_notice(UUID) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.claim_circle_growth_notice(UUID) TO authenticated;

-- Default levels and rewards given to every organization.
CREATE FUNCTION public.circle_seed_growth(p_organization_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.circle_growth_settings(organization_id) VALUES(p_organization_id) ON CONFLICT DO NOTHING;
 INSERT INTO public.circle_growth_levels(organization_id,level,title,xp_required)
 SELECT p_organization_id,seed.level,seed.title,seed.xp FROM (VALUES
  (1,'Getting Started',0),(2,'Taking Root',100),(3,'Growing Together',300),
  (4,'Branching Out',600),(5,'Bearing Fruit',1000),(6,'Standing Firm',1500)) AS seed(level,title,xp)
 ON CONFLICT DO NOTHING;
 INSERT INTO public.circle_milestone_rewards(organization_id,level,title,description)
 SELECT p_organization_id,level_row.level,'Level '||level_row.level,'Recognition for reaching '||level_row.title||'.'
 FROM public.circle_growth_levels level_row WHERE level_row.organization_id=p_organization_id AND level_row.level>1
 ON CONFLICT DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.circle_seed_growth(UUID) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.get_circle_growth_enabled(p_organization_id UUID)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.circle_has_active_org_access(p_organization_id) OR NOT public.circle_is_org_admin(p_organization_id) THEN
  RAISE EXCEPTION 'Organization administrator access required' USING ERRCODE='42501';
 END IF;
 RETURN coalesce((SELECT enabled FROM public.circle_growth_settings WHERE organization_id=p_organization_id),false);
END;
$$;
REVOKE ALL ON FUNCTION public.get_circle_growth_enabled(UUID) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_circle_growth_enabled(UUID) TO authenticated;

CREATE FUNCTION public.set_circle_growth_enabled(p_organization_id UUID,p_enabled BOOLEAN)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.circle_has_active_org_access(p_organization_id) OR NOT public.circle_is_org_admin(p_organization_id) THEN
  RAISE EXCEPTION 'Organization administrator access required' USING ERRCODE='42501';
 END IF;
 IF p_enabled IS NULL THEN RAISE EXCEPTION 'Choose whether levels are enabled'; END IF;
 PERFORM public.circle_seed_growth(p_organization_id);
 UPDATE public.circle_growth_settings SET enabled=p_enabled,activated_at=CASE WHEN p_enabled AND NOT enabled THEN now() ELSE activated_at END
  WHERE organization_id=p_organization_id;
END;
$$;
REVOKE ALL ON FUNCTION public.set_circle_growth_enabled(UUID,BOOLEAN) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_circle_growth_enabled(UUID,BOOLEAN) TO authenticated;

DO $$ DECLARE organization UUID; BEGIN
 FOR organization IN SELECT id FROM public.organizations LOOP PERFORM public.circle_seed_growth(organization); END LOOP;
END $$;
COMMIT;
