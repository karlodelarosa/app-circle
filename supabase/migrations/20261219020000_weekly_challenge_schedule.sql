BEGIN;

CREATE TABLE public.circle_weekly_challenge_settings (
  organization_id UUID PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE public.circle_weekly_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  week INTEGER NOT NULL CHECK (week > 0),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  mission TEXT NOT NULL CHECK (char_length(btrim(mission)) BETWEEN 1 AND 2000),
  details JSONB NOT NULL CHECK (jsonb_typeof(details) = 'array'),
  icebreaker TEXT NOT NULL CHECK (char_length(btrim(icebreaker)) BETWEEN 1 AND 2000),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  requires_photo BOOLEAN NOT NULL DEFAULT false,
  badge_key TEXT NOT NULL CHECK (badge_key IN ('hello','faith','word','leaders','gratitude')),
  badge_title TEXT NOT NULL CHECK (char_length(btrim(badge_title)) BETWEEN 1 AND 120),
  bible_reference JSONB CHECK (bible_reference IS NULL OR jsonb_typeof(bible_reference) = 'object'),
  published BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (organization_id, week),
  UNIQUE (organization_id, starts_at),
  -- Whole Manila Monday weeks plus unique starts prevent overlapping missions.
  CHECK (extract(isodow FROM starts_at AT TIME ZONE 'Asia/Manila') = 1),
  CHECK ((starts_at AT TIME ZONE 'Asia/Manila')::time = time '00:00'),
  CHECK (ends_at = starts_at + interval '168 hours')
);

ALTER TABLE public.circle_weekly_challenge_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.circle_weekly_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.circle_weekly_challenge_settings, public.circle_weekly_challenges FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.circle_weekly_challenge_settings, public.circle_weekly_challenges TO authenticated;

CREATE POLICY weekly_challenge_settings_read ON public.circle_weekly_challenge_settings
  FOR SELECT TO authenticated USING (public.circle_has_active_org_access(organization_id));
CREATE POLICY weekly_challenges_read ON public.circle_weekly_challenges
  FOR SELECT TO authenticated USING (
    published AND public.circle_has_active_org_access(organization_id)
    AND EXISTS (SELECT 1 FROM public.circle_weekly_challenge_settings setting
      WHERE setting.organization_id = circle_weekly_challenges.organization_id AND setting.enabled)
  );

-- Owner-only helper: also used by the validated admin enablement RPC for new orgs.
CREATE FUNCTION public.circle_seed_weekly_challenges(p_organization_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.circle_weekly_challenge_settings(organization_id) VALUES (p_organization_id)
    ON CONFLICT (organization_id) DO NOTHING;
  INSERT INTO public.circle_weekly_challenges (
    organization_id,week,title,mission,details,icebreaker,starts_at,ends_at,
    requires_photo,badge_key,badge_title,bible_reference
  )
  SELECT p_organization_id, mission.week, mission.title, mission.mission, mission.details::jsonb,
    mission.icebreaker, timestamptz '2026-12-21 00:00:00+08' + (mission.week-1) * interval '168 hours',
    timestamptz '2026-12-21 00:00:00+08' + mission.week * interval '168 hours',
    mission.requires_photo, mission.badge_key, mission.badge_title, mission.bible_reference::jsonb
  FROM (VALUES
    (1,'Hello, Circles!','Take a selfie and introduce yourself to the Circles community.',
      '["Share a selfie of yourself.","Write a short introduction: your name, what you do, and what you’re excited about in Circles."]',
      'Share one thing you learned about someone from their introduction.',true,'hello','Hello, Circles!',NULL),
    (2,'Share Jesus','Share Jesus with a friend and post about your experience in Circles.',
      '["Have a conversation about Jesus with a friend.","Share your experience and what you learned. Keep your friend’s personal details private."]',
      'What did you learn from your conversation this week?',false,'faith','Faith Shared',NULL),
    (3,'Into the Word','Read John chapter 4 and post your personal reflection.',
      '["Read John chapter 4.","Share a verse or moment that stood out and what it means for your life."]',
      'Which part of John 4 stayed with you this week?',false,'word','Into the Word','{"book":"JHN","chapter":4,"label":"John 4"}'),
    (4,'Find the Leaders','Find all your Circle leaders and take a selfie with each of them.',
      '["Connect with your Circle leaders and take a selfie with each of them.","Share your photos with a short caption. You can use a collage if you have more than four photos."]',
      'What is something you appreciate about your Circle leaders?',true,'leaders','Connected to Our Leaders',NULL),
    (5,'Three Blessings','Share three things you are grateful to God for this week.',
      '["Take a moment to notice God’s goodness this week.","Share three things you’re grateful for and why they matter to you."]',
      'Which blessing surprised you most this week?',false,'gratitude','Grateful Heart',NULL)
  ) AS mission(week,title,mission,details,icebreaker,requires_photo,badge_key,badge_title,bible_reference)
  ON CONFLICT (organization_id,week) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.circle_seed_weekly_challenges(UUID) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.set_circle_weekly_challenges_enabled(p_organization_id UUID, p_enabled BOOLEAN)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.circle_has_active_org_access(p_organization_id)
    OR NOT public.circle_is_org_admin(p_organization_id) THEN
    RAISE EXCEPTION 'Organization administrator access required' USING ERRCODE = '42501';
  END IF;
  IF p_enabled IS NULL THEN RAISE EXCEPTION 'Choose whether challenges are enabled'; END IF;
  PERFORM public.circle_seed_weekly_challenges(p_organization_id);
  UPDATE public.circle_weekly_challenge_settings SET enabled = p_enabled WHERE organization_id = p_organization_id;
END;
$$;
REVOKE ALL ON FUNCTION public.set_circle_weekly_challenges_enabled(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_circle_weekly_challenges_enabled(UUID, BOOLEAN) TO authenticated;

CREATE FUNCTION public.get_circle_weekly_challenge_schedule(p_organization_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE feature_enabled BOOLEAN;
BEGIN
  IF auth.uid() IS NULL OR NOT public.circle_has_active_org_access(p_organization_id) THEN
    RAISE EXCEPTION 'Active organization access required' USING ERRCODE = '42501';
  END IF;
  SELECT enabled INTO feature_enabled FROM public.circle_weekly_challenge_settings WHERE organization_id = p_organization_id;
  RETURN jsonb_build_object(
    'enabled', COALESCE(feature_enabled,false), 'serverNow', now(),
    'challenges', CASE WHEN feature_enabled THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id',id,'organizationId',organization_id,'week',week,'title',title,'mission',mission,
        'details',details,'icebreaker',icebreaker,'startsAt',starts_at,'endsAt',ends_at,
        'requiresPhoto',requires_photo,'badgeKey',badge_key,'badgeTitle',badge_title,'bibleReference',bible_reference
      ) ORDER BY starts_at) FROM public.circle_weekly_challenges WHERE organization_id = p_organization_id AND published
    ),'[]'::jsonb) ELSE '[]'::jsonb END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_circle_weekly_challenge_schedule(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_circle_weekly_challenge_schedule(UUID) TO authenticated;

DO $$ DECLARE organization UUID;
BEGIN
  FOR organization IN SELECT id FROM public.organizations LOOP
    PERFORM public.circle_seed_weekly_challenges(organization);
  END LOOP;
END $$;

COMMIT;
