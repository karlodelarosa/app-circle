BEGIN;

-- Both apps read this same schedule. Include provisioned Circles accounts even
-- when they do not have a Ministry Lens organization_members row.
CREATE FUNCTION public.circle_can_read_weekly_challenges(p_organization_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND public.circle_org_enabled(p_organization_id)
    AND (public.circle_has_active_org_access(p_organization_id) OR EXISTS (
      SELECT 1 FROM public.circle_user_links link
      WHERE link.organization_id = p_organization_id
        AND link.user_id = auth.uid() AND link.status = 'active'
    ));
$$;
REVOKE ALL ON FUNCTION public.circle_can_read_weekly_challenges(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.circle_can_read_weekly_challenges(UUID) TO authenticated;

DROP POLICY weekly_challenge_settings_read ON public.circle_weekly_challenge_settings;
CREATE POLICY weekly_challenge_settings_read ON public.circle_weekly_challenge_settings
  FOR SELECT TO authenticated USING (public.circle_can_read_weekly_challenges(organization_id));
DROP POLICY weekly_challenges_read ON public.circle_weekly_challenges;
CREATE POLICY weekly_challenges_read ON public.circle_weekly_challenges
  FOR SELECT TO authenticated USING (
    published AND public.circle_can_read_weekly_challenges(organization_id)
    AND EXISTS (SELECT 1 FROM public.circle_weekly_challenge_settings setting
      WHERE setting.organization_id = circle_weekly_challenges.organization_id AND setting.enabled)
  );

CREATE OR REPLACE FUNCTION public.get_circle_weekly_challenge_schedule(p_organization_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE feature_enabled BOOLEAN;
BEGIN
  IF NOT public.circle_can_read_weekly_challenges(p_organization_id) THEN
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

CREATE FUNCTION public.get_managed_circle_weekly_challenges(p_organization_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.circle_is_org_admin(p_organization_id)
    OR NOT public.circle_org_enabled(p_organization_id) THEN
    RAISE EXCEPTION 'Active organization administrator access required' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'enabled', COALESCE((SELECT enabled FROM public.circle_weekly_challenge_settings WHERE organization_id = p_organization_id), false),
    'challenges', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', id, 'week', week, 'title', title, 'mission', mission,
      'starts_at', starts_at, 'ends_at', ends_at, 'published', published
    ) ORDER BY starts_at DESC) FROM public.circle_weekly_challenges WHERE organization_id = p_organization_id), '[]'::jsonb)
  );
END;
$$;

CREATE FUNCTION public.create_circle_weekly_challenge(p_organization_id UUID, p_challenge JSONB)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE challenge_id UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT public.circle_is_org_admin(p_organization_id)
    OR NOT public.circle_org_enabled(p_organization_id) THEN
    RAISE EXCEPTION 'Active organization administrator access required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_challenge) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_challenge->'details') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Provide challenge details as a list' USING ERRCODE = '23514';
  END IF;
  IF jsonb_array_length(p_challenge->'details') NOT BETWEEN 1 AND 20 OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_challenge->'details') detail
    WHERE jsonb_typeof(detail) <> 'string' OR char_length(btrim(detail #>> '{}')) NOT BETWEEN 1 AND 2000
  ) THEN
    RAISE EXCEPTION 'Provide 1 to 20 nonempty mission steps, up to 2000 characters each' USING ERRCODE = '23514';
  END IF;

  -- Serialize numbering per organization; publication and enablement are atomic.
  PERFORM 1 FROM public.organizations WHERE id = p_organization_id FOR UPDATE;
  INSERT INTO public.circle_weekly_challenges (
    organization_id, week, title, mission, details, icebreaker, starts_at, ends_at,
    requires_photo, badge_key, badge_title, published
  ) VALUES (
    p_organization_id,
    (SELECT COALESCE(max(week), 0) + 1 FROM public.circle_weekly_challenges WHERE organization_id = p_organization_id),
    btrim(p_challenge->>'title'), btrim(p_challenge->>'mission'), p_challenge->'details',
    btrim(p_challenge->>'icebreaker'), (p_challenge->>'starts_at')::timestamptz,
    (p_challenge->>'ends_at')::timestamptz, COALESCE((p_challenge->>'requires_photo')::boolean, false),
    p_challenge->>'badge_key', btrim(p_challenge->>'badge_title'), true
  ) RETURNING id INTO challenge_id;
  INSERT INTO public.circle_weekly_challenge_settings(organization_id, enabled)
    VALUES (p_organization_id, true) ON CONFLICT (organization_id) DO UPDATE SET enabled = true;
  RETURN challenge_id;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'That week already has a challenge. Choose another Monday.' USING ERRCODE = '23505';
END;
$$;

REVOKE ALL ON FUNCTION public.get_managed_circle_weekly_challenges(UUID), public.create_circle_weekly_challenge(UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_managed_circle_weekly_challenges(UUID), public.create_circle_weekly_challenge(UUID, JSONB) TO authenticated;
COMMIT;
